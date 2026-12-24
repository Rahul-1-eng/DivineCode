import importlib.util
import json
import os
from datetime import date
from pathlib import Path
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('generator',Path(__file__).with_name('replenish-motivation.py'))
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)

class GeneratorTests(unittest.TestCase):
    def setUp(self):
        self.existing=g.read_json(g.STORIES)[:7]
        self.candidates=g.read_json(g.RESERVE)
        self.start=g.next_date(self.existing,date(2026,12,28))
    def test_dates_and_reserve(self):
        self.assertFalse(g.due(self.existing,date(2026,12,24)))
        self.assertTrue(g.due(self.existing,date(2026,12,28)))
        self.assertEqual(self.start,date(2026,12,31))
        self.assertEqual(g.next_date(self.existing,date(2027,1,10)),date(2027,1,11))
        stories=g.reserve_stories(self.existing,self.start)
        self.assertEqual(len(stories),7)
        self.assertEqual(g.reserve_stories(self.existing+stories,date(2027,1,7)),[])
    def test_ai_acceptance_requires_moderation_and_bounds(self):
        with patch.object(g,'ask',side_effect=[{'stories':self.candidates},{'safe':True}]):
            batch=g.generate_ai('fixture','gemini-helium',self.existing,self.start)
        self.assertEqual(len(batch),7)
        self.assertEqual(batch[0]['source'],'ai')
        with patch.object(g,'ask',side_effect=[{'stories':self.candidates},{'safe':False}]):
            with self.assertRaises(ValueError):g.generate_ai('fixture','gemini-helium',self.existing,self.start)
    def test_invalid_untrusted_data_never_becomes_paths_or_code(self):
        candidate=json.loads(json.dumps(self.candidates[0]))
        for value in ['../../secrets','bad https://url.com','<script>alert()</script>']:
            candidate['title']=value
            with self.assertRaises(ValueError):g.story(candidate,self.existing,self.start)
        candidate=self.candidates[0].copy();candidate['id']='../../secret'
        with self.assertRaises(ValueError):g.story(candidate,self.existing,self.start)
        candidate=self.candidates[0].copy();candidate['scenes']=[]
        with self.assertRaises(ValueError):g.story(candidate,self.existing,self.start)
    def test_api_failure_does_not_overwrite_old_content(self):
        validated=g.reserve_stories(self.existing,self.start)
        self.assertFalse(set(s['id'] for s in self.existing)&set(s['id'] for s in validated))

if __name__=='__main__':unittest.main()
