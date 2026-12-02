import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from types import SimpleNamespace

from backend.paper_qa import (
    CitationValidationError,
    answer_question,
    clear_history,
    delete_paper_index,
    get_history,
    index_status,
    index_translation,
    retrieve_evidence,
    validate_qa_response,
)


class FakeCompletions:
    def __init__(self, content: str) -> None:
        self.content = content
        self.calls = 0

    def create(self, **kwargs):
        self.calls += 1
        self.payload = json.loads(kwargs["messages"][1]["content"])
        message = SimpleNamespace(content=self.content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])


class FakeClient:
    def __init__(self, content: str) -> None:
        self.chat = SimpleNamespace(completions=FakeCompletions(content))


class PaperQATests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.db_path = root / "paper_qa.sqlite3"
        self.translation_path = root / "translation.json"
        self.translation_path.write_text(
            json.dumps(
                {
                    "title": "Search Test",
                    "sections": [
                        {
                            "id": "method",
                            "title": "Method",
                            "paragraphs": [
                                {
                                    "id": "method-p1",
                                    "page": 3,
                                    "status": "translated",
                                    "sourceText": "The model learns to call a search engine with reinforcement learning.",
                                    "translation": "该模型通过强化学习来调用搜索引擎。",
                                },
                                {
                                    "id": "method-p2",
                                    "page": 4,
                                    "status": "translated",
                                    "sourceText": "The reward is based on final answer correctness.",
                                    "translation": "奖励取决于最终答案是否正确。",
                                },
                            ],
                        }
                    ],
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        self.temp.cleanup()

    def test_index_and_bilingual_retrieval(self) -> None:
        indexed = index_translation(self.db_path, "arxiv:test", self.translation_path)
        self.assertEqual(2, indexed["chunks"])
        self.assertTrue(index_status(self.db_path, "arxiv:test", self.translation_path)["ready"])
        evidence = retrieve_evidence(self.db_path, "arxiv:test", "怎样用强化学习调用搜索引擎？", limit=1)
        self.assertEqual("method-p1", evidence[0]["paragraphId"])

    def test_unknown_model_citation_is_rejected(self) -> None:
        evidence = [{"evidenceId": "S1"}]
        with self.assertRaises(CitationValidationError):
            validate_qa_response(
                {"answerMarkdown": "Unsupported [S9]", "usedEvidenceIds": ["S9"], "insufficientEvidence": False},
                evidence,
            )

    def test_answer_is_saved_with_validated_citation(self) -> None:
        index_translation(self.db_path, "arxiv:test", self.translation_path)
        client = FakeClient(
            json.dumps(
                {"answerMarkdown": "模型使用强化学习。[S1]", "usedEvidenceIds": ["S1"], "insufficientEvidence": False},
                ensure_ascii=False,
            )
        )
        answer = answer_question(
            self.db_path,
            "arxiv:test",
            "session-1",
            "模型如何使用搜索？",
            client,
            "fake-model",
            selected_paragraph_id="method-p1",
        )
        self.assertEqual("method-p1", answer["citations"][0]["paragraphId"])
        history = get_history(self.db_path, "arxiv:test", "session-1")
        self.assertEqual(["user", "assistant"], [item["role"] for item in history])

    def test_selected_quote_is_context_and_cannot_supply_a_citation(self) -> None:
        index_translation(self.db_path, "paper", self.translation_path)
        client = FakeClient(json.dumps({
            "answerMarkdown": "Claim [S9]", "usedEvidenceIds": ["S9"], "insufficientEvidence": False,
        }))
        quote = "Text mentioning [S9]"
        answer = answer_question(
            self.db_path, "paper", "session", "Explain", client, "fake-model",
            selected_paragraph_id="method-p2", selected_quote=quote,
        )
        self.assertEqual(quote, client.chat.completions.payload["selectedQuote"])
        self.assertEqual("method-p2", client.chat.completions.payload["evidence"][0]["paragraphId"])
        self.assertTrue(answer["insufficientEvidence"])
        self.assertEqual([], answer["citations"])

    def test_annotations_api_scopes_records_and_preserves_them_after_cache_clear(self) -> None:
        from fastapi.testclient import TestClient
        from backend.server import app

        with patch("backend.server.QA_DB_PATH", self.db_path):
            client = TestClient(app)
            route = "/api/papers/arxiv:hep-th%2F9901001/annotations"
            annotation = {
                "paragraphId": "method-p1", "section": "Method", "page": 3,
                "excerpt": "an excerpt", "fingerprint": "a" * 64, "note": "First note",
            }
            created = client.post(route, json=annotation)
            self.assertEqual(201, created.status_code, created.text)
            annotation_id = created.json()["id"]
            item = f"{route}/{annotation_id}"
            other = f"/api/papers/other/annotations/{annotation_id}"
            self.assertEqual(404, client.delete(other).status_code)
            self.assertEqual(422, client.patch(item, json={"note": "  "}).status_code)
            self.assertEqual(200, client.patch(item, json={"note": "Updated"}).status_code)
            clear_history(self.db_path, "arxiv:hep-th/9901001", "session")
            delete_paper_index(self.db_path, "arxiv:hep-th/9901001")
            restored = TestClient(app).get(route).json()["annotations"]
            self.assertEqual([{**annotation, "id": annotation_id, "note": "Updated"}], restored)
            self.assertEqual(200, client.delete(item).status_code)
            self.assertEqual([], client.get(route).json()["annotations"])

    def test_pdf_notes_round_trip_preserves_anchor_during_edits(self) -> None:
        from fastapi.testclient import TestClient
        from backend.server import app

        with patch("backend.server.QA_DB_PATH", self.db_path):
            client = TestClient(app)
            base = "/api/papers/arxiv:hep-th%2F9901001"
            anchor = {"document": "abcdef12", "rects": [[.2, .3, .4, .02]]}
            payload = {"anchor": anchor, "page": 2, "excerpt": "policy gradient", "color": "green"}
            created = client.post(f"{base}/pdf-notes", json=payload)
            self.assertEqual(201, created.status_code, created.text)
            annotation_id = created.json()["id"]
            edit = {"color": "blue", "note": "My note", "translation": "策略梯度"}
            self.assertEqual(200, client.patch(f"{base}/pdf-notes/{annotation_id}", json=edit).status_code)
            note, = client.get(f"{base}/annotations").json()["annotations"]
            self.assertEqual({**anchor, "color": "blue", "translation": "策略梯度"}, note["pdf"])
            self.assertEqual("My note", note["note"])
            self.assertEqual(404, client.patch(f"/api/papers/other/pdf-notes/{annotation_id}", json=edit).status_code)
            invalid = {**payload, "anchor": {**anchor, "rects": [[-1, .3, .4, .02]]}}
            self.assertEqual(422, client.post(f"{base}/pdf-notes", json=invalid).status_code)
            self.assertEqual(200, client.delete(f"{base}/annotations/{annotation_id}").status_code)
            self.assertEqual([], client.get(f"{base}/annotations").json()["annotations"])


if __name__ == "__main__":
    unittest.main()
