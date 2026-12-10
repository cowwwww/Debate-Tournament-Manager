"""32 individual entrants: exercise room ballots and automatic advancement together."""
import time
from test_judge_sync import PocketBaseTestCase
import test_match_rooms


class Championship(PocketBaseTestCase):
    room = test_match_rooms.MatchRoomTests.room

    def test_rooms_through_final(self):
        event = self.create('tournaments', {'name':'模拟全国赛','title':'模拟全国赛','playersPerTeam':1})
        tid = event['id']
        teams = []
        for i in range(32):
            t = self.apply(tid, f'测试选手{i}')
            self.update('registrations',t,{'status':'approved'})
            teams.append(t['id'])
        accompanying=[self.create('judges',{'fullName':f'随评{i}','status':'approved','judgeTypes':['随队评委'],'teamId':teams[i],'tournamentId':tid}) for i in range(16)]
        judges = [self.create('judges',{'fullName':f'裁判{i}','status':'approved'})['id'] for i in range(9)]
        timer=self.request('/api/collections/timers/records/9kwcwwbcuajs3i1')
        steps=timer['timerSteps']; self.assertEqual([s['duration'] for s in steps],[1200,120,150,120,150,150,150,180,180,180,240]); self.update('timers',timer,{'timerSteps':[{**s,'duration':.01} for s in steps]})
        self.request(f'/api/brackets/{tid}/generate','POST',{'teamIds':teams})
        expected = teams
        for rnd in range(1,6):
            matches = sorted([m for m in self.request('/api/collections/matches/records?perPage=500')['items'] if m['tournamentId']==tid and m['round']==f'第{rnd}轮'],key=lambda m:m['bracketPosition'])
            self.assertEqual([m[k] for m in matches for k in ['sideAId','sideBId']],expected)
            expected=[]
            for pos,m in enumerate(matches):
                panel=[accompanying[{0:2,2:0}.get(pos,pos)]['id']] if rnd==1 else ([judges[pos]] if rnd<=3 else judges[pos*3:pos*3+3])
                if rnd==1 and pos==0:
                    with self.assertRaisesRegex(AssertionError,'400'):
                        self.update('matches',m,{'judgeIds':[accompanying[0]['id']]})
                self.update('matches',m,{'judgeIds':panel,'chairmanId':judges[-1]})
                cfg={'timerId':timer['id'],'prepFirst':True,'soundChecksEnabled':True,'autoAnnouncements':True}
                plan=self.room(m,'plan',cfg,admin=True)
                clip={'url':'/end.wav','seconds':.001}
                cfg.update(cueAudio={c['key']:clip for c in plan['cues']},checkAudio={c['key']:clip for c in plan['checks']},stepAudio={str(c['index']):{'start':clip,'end':clip} for c in plan['steps']})
                setup=self.room(m,'setup',cfg,admin=True)
                tokens={c['key']:self.room(m,'login',{'code':c['code']})['token'] for c in setup['issuedCodes']}
                people=setup['room']['people']
                self.assertEqual(len(tokens),3+len(panel))
                for token in tokens.values(): self.room(m,'action',{'token':token,'action':'ready'})
                exercised=[]
                for _ in range(80):
                    time.sleep(.02)
                    state=self.room(m,'state',{'token':token}); seg=state['segments'][state['index']]
                    if seg['kind']=='ballots':break
                    if seg['kind']=='check':
                        self.room(m,'action',{'action':'check_complete','index':state['index']},admin=True)
                    if seg['kind']=='decision':
                        action='run_optional' if pos%2 else 'skip_optional'
                        exercised.append(action)
                        self.room(m,'action',{'action':action,'index':state['index']},admin=True)
                self.assertEqual(seg['kind'],'ballots');self.assertEqual(len(exercised),1)
                side='B' if pos%2 else 'A'
                speaker=next(p for p in people if p.get('side')==side and p['role']=='member')
                voters=[tokens[p['key']] for p in people if p['role']=='judge']
                for token in voters:
                    state=self.room(m,'ballot',{'token':token,'votes':{'impression':side,'stage':side,'decisive':side}})
                self.assertIsNone(state['ballotStatus']['final'])
                self.assertEqual(self.room(m,'prepare-results',{'token':voters[0]})['status'],'ready')
                record=next(r for r in self.request('/api/collections/match_rooms/records?perPage=500')['items'] if r['matchId']==m['id'])
                data=record['data']
                for clips in data['resultAudio'].values():
                    for clip in clips:clip['seconds']=.005
                self.update('match_rooms',record,{'data':data})
                self.room(m,'state',{'token':voters[0]})
                for token in voters:
                    time.sleep(.05)
                    state=self.room(m,'state',{'token':token})
                    with self.assertRaisesRegex(AssertionError,'五分钟'):
                        self.room(m,'action',{'token':token,'action':'check_complete','index':state['index']})
                    self.elapse_feedback(m)
                    self.room(m,'action',{'token':token,'action':'check_complete','index':state['index']})
                state=self.room(m,'state',{'token':voters[0]})
                self.assertEqual(state['ballotStatus']['final']['winner'],side)
                saved=self.request('/api/collections/matches/records/'+m['id'])
                self.assertEqual(saved['result'], '正方胜' if side=='A' else '反方胜')
                with self.assertRaisesRegex(AssertionError,'赛果'):
                    self.room(m,'action',{'action':'reset'},admin=True)
                expected.append(m['side'+side+'Id'])
        self.assertEqual(len(expected),1)
