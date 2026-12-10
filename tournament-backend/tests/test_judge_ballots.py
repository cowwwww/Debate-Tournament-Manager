import base64
import json
import time
from concurrent.futures import ThreadPoolExecutor
from test_judge_sync import PocketBaseTestCase
import test_match_rooms

class JudgeBallotTests(PocketBaseTestCase):
    fixture = test_match_rooms.MatchRoomTests.fixture
    room = test_match_rooms.MatchRoomTests.room
    ready = test_match_rooms.MatchRoomTests.ready

    def record(self, match):
        return next(r for r in self.request('/api/collections/match_rooms/records?perPage=500')['items'] if r['matchId']==match['id'])

    def test_private_notebook_attachments_revision_and_reset(self):
        match, _, setup, tokens = self.fixture()
        judge = next(i for i,p in enumerate(setup['room']['people']) if p['role']=='judge')
        body={'token':tokens[judge], 'mode':'save','notes':'Private judging notes', 'files':[{'name':'notes.txt','type':'text/plain','base64':base64.b64encode(b'my notes').decode()}],'revision':0}
        saved=self.room(match,'notebook',body)
        self.assertEqual(saved['revision'],1)
        self.assertEqual(self.room(match,'notebook',{'token':tokens[judge]})['files'],body['files'])
        with self.assertRaises(AssertionError):self.room(match,'notebook',body)
        for token in tokens[:3]:
            with self.assertRaises(AssertionError):self.room(match,'notebook',{'token':token,'judgeKey':setup['room']['people'][judge]['key']})
        with self.assertRaises(AssertionError):self.request('/api/collections/judge_notebooks/records',anonymous=True)
        self.assertNotIn('Private judging notes',json.dumps(self.room(match,'state',{'token':tokens[0]})))
        admin=self.room(match,'notebook',{'judgeKey':setup['room']['people'][judge]['key']},admin=True)
        self.assertEqual(admin['notes'],'Private judging notes')
        bad={**body,'revision':1,'files':[{'name':'bad.html','type':'text/html','base64':'AA=='}]}
        with self.assertRaises(AssertionError):self.room(match,'notebook',bad)
        self.room(match,'action',{'action':'reset'},admin=True)
        self.assertEqual(self.room(match,'notebook',{'token':tokens[judge]})['notes'],body['notes'])
        other,_,_,_=self.fixture()
        with self.assertRaises(AssertionError):self.room(other,'notebook',{'token':tokens[judge]})

    def test_three_judges_reveal_order_locking_feedback_and_real_result(self):
        match,config,_,_=self.fixture([{'label':'Speech','duration':.01}])
        extra=self.create('judges',{'fullName':'Third judge','status':'approved'})
        match=self.update('matches',match,{'chairmanId':'','judgeIds':match['judgeIds']+[extra['id']]})
        setup=self.room(match,'setup',config,admin=True)['room']
        tokens=[self.room(match,'login',{'code':c['code']})['token'] for c in setup['codes']]
        self.ready(match,tokens);time.sleep(.02)
        voters=[(i,p) for i,p in enumerate(setup['people']) if p['role']=='judge']
        votes=[{'impression':'A','stage':'A','decisive':'B'}, {'impression':'A','stage':'B','decisive':'B'}, {'impression':'B','stage':'A','decisive':'A'}]
        with self.assertRaises(AssertionError):self.room(match,'prepare-results',{'token':tokens[0]})
        with self.assertRaises(AssertionError):self.room(match,'ballot',{'token':tokens[0],'votes':votes[0]})
        with self.assertRaises(AssertionError):self.room(match,'ballot',{'token':tokens[voters[0][0]],'votes':{'impression':'A'}})
        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(lambda pair:self.room(match,'ballot',{'token':tokens[pair[0][0]],'votes':pair[1]}),zip(voters,votes)))
        state=self.room(match,'state',{'token':tokens[0]})
        self.assertEqual(state['ballotStatus']['submitted'],3)
        self.assertIsNone(state['ballotStatus']['impression']);self.assertIsNone(state['ballotStatus']['final']);self.assertIsNone(state['ballotStatus']['mine'])
        self.assertEqual(self.room(match,'ballot',{'token':tokens[voters[0][0]],'votes':votes[0]})['ballotStatus']['submitted'],3)
        with self.assertRaises(AssertionError):self.room(match,'ballot',{'token':tokens[voters[0][0]],'votes':votes[1]})
        generated=self.room(match,'prepare-results',{'token':tokens[0]})
        self.assertEqual(generated['status'],'ready',generated)
        record=self.record(match);data=record['data']
        final=''.join(c['text'] for c in data['resultAudio']['final'])
        self.assertIn('正方5票，反方4票',final);self.assertIn('正方Room A获胜',final);self.assertIn('期待与您下次再见',final)
        for clips in data['resultAudio'].values():
            for clip in clips:clip['seconds']=.005
        self.update('match_rooms',record,{'data':data})
        revealed=self.room(match,'state',{'token':tokens[0]})
        self.assertEqual(revealed['ballotStatus']['impression']['counts'],{'A':2,'B':1})
        self.assertIsNone(revealed['ballotStatus']['final'])
        self.assertNotIn('正方5票',json.dumps(revealed,ensure_ascii=False))
        self.assertEqual(self.request('/api/collections/matches/records/'+match['id'])['result'],'')
        for i,p in voters:
            time.sleep(.03)
            current=self.room(match,'state',{'token':tokens[i]})
            self.assertEqual(current['segments'][current['index']]['targetKey'],p['key'])
            with self.assertRaises(AssertionError):self.room(match,'action',{'token':tokens[0],'action':'check_complete','index':current['index']})
            self.elapse_feedback(match)
            self.room(match,'action',{'token':tokens[i],'action':'check_complete','index':current['index']})
            with self.assertRaises(AssertionError):self.room(match,'action',{'token':tokens[i],'action':'check_complete','index':current['index']})
        finalstate=self.room(match,'state',{'token':tokens[0]})
        self.assertEqual(finalstate['ballotStatus']['final']['A'],5)
        self.assertEqual(finalstate['ballotStatus']['final']['B'],4)
        self.assertEqual(self.request('/api/collections/matches/records/'+match['id'])['result'],'正方胜')
        scores = self.request('/api/collections/judge_scores/records?perPage=500', anonymous=True)['items']
        scores = [score for score in scores if score['matchId'] == match['id']]
        self.assertEqual(len(scores), 3)
        self.assertEqual(sum(score['sideAScore'] for score in scores), 5)
        self.assertEqual(sum(score['sideBScore'] for score in scores), 4)
        self.assertCountEqual([score['judgeId'] for score in scores], match['judgeIds'])
