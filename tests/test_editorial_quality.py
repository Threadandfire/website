import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.editorial_quality import validate_draft, word_count

HEADER = "HEADLINE: Example\nEXCERPT: A short lead.\n"
ARTICLE = " ".join(["A relevant analysis of the story and its context."] * 40)
NOTES = "\n\nEditorial checks:\nSensitive: explicit human approval required.\nRecommended category: Society"
def citations(index, url="https://example.org/research"):
    return [{"url":url, "start_index":index}]
class QualityTests(unittest.TestCase):
    def test_valid_remains_reviewable(self):
        self.assertEqual(validate_draft(HEADER+ARTICLE+NOTES,citations(len(HEADER)+15))[2],[])
    def test_notes_do_not_count(self):
        self.assertTrue(validate_draft(HEADER+"Short."+NOTES+ARTICLE,citations(len(HEADER)+1))[2])
    def test_social_only(self):
        self.assertTrue(validate_draft(HEADER+ARTICLE+NOTES,citations(len(HEADER)+1,"https://www.tiktok.com/video/123"))[2])
    def test_notes_only_source(self):
        self.assertTrue(validate_draft(HEADER+ARTICLE+NOTES,citations(len(HEADER)+len(ARTICLE)+30))[2])
    def test_bad_format(self):
        self.assertTrue(validate_draft(ARTICLE+NOTES,[])[2])
    def test_missing_category(self):
        self.assertTrue(validate_draft(HEADER+ARTICLE+NOTES.replace("Society","Invalid"),citations(len(HEADER)+1))[2])
    def test_urls_not_words(self):
        self.assertEqual(word_count("A [credible source](https://example.org/a) https://example.org/b"),3)
if __name__=="__main__": unittest.main()
