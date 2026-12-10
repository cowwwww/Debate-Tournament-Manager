import json
import time
import subprocess
from concurrent.futures import ThreadPoolExecutor
import unittest
from test_judge_sync import PocketBaseTestCase


class MatchRoomTests(PocketBaseTestCase):
    def fixture(self, steps=None):
        teams = [self.team('Room A'), self.team('Room B')]
        members = [self.member(team, f'Room member {i}', role='member', isCompeting=True) for i, team in enumerate(teams)]
        judges = [self.create('judges', {'fullName': 'Room judge ' + str(i), 'status': 'approved'}) for i in range(2)]
        timer = self.create('timers', {'name': 'Room test timer', 'timerSteps': steps or [{'label': 'Speech', 'duration': 60}]})
        match = self.create('matches', {'tournamentId': 'test-tournament', 'round': 'Test round',
            'sideAId': teams[0]['id'], 'sideBId': teams[1]['id'],
            'sideACompetingMembers': [members[0]['id']], 'sideBCompetingMembers': [members[1]['id']],
            'judgeIds': [j['id'] for j in judges], 'chairmanId': judges[0]['id']})
        config = {'timerId': timer['id'], 'musicUrl': '/sounds/before2.wav', 'musicSeconds': .2}
        setup = self.room(match, 'setup', config, admin=True)
        tokens = [self.room(match, 'login', {'code': code['code']})['token'] for code in setup['issuedCodes']]
        return match, config, setup, tokens

    def room(self, match, operation, body=None, admin=False):
        return self.request(f'/api/match-room/{match["id"]}/{operation}', 'GET' if body is None else 'POST', body, anonymous=not admin)

    def ready(self, match, tokens):
        result = None
        for token in tokens:
            result = self.room(match, 'action', {'token': token, 'action': 'ready'})
        return result

    def test_room_ready_pause_resume_and_session_scope(self):
        match, config, setup, tokens = self.fixture()
        for token in tokens[:-1]:
            self.assertEqual(self.room(match, 'action', {'token': token, 'action': 'ready'})['phase'], 'waiting')
        started = self.room(match, 'action', {'token': tokens[-1], 'action': 'ready'})
        self.assertEqual(started['phase'], 'running')
        self.assertEqual(started['segments'][0]['kind'], 'timer')
        self.assertNotIn('codeHash', json.dumps(started))
        self.assertNotIn('tokenHash', json.dumps(started))
        with self.assertRaises(AssertionError):
            self.room(match, 'action', {'token':tokens[0],'action':'pause'})
        chair = next(i for i,p in enumerate(setup['room']['people']) if p['role']=='chairman')
        paused=self.room(match,'action',{'token':tokens[chair],'action':'pause'})
        self.assertEqual(paused['phase'],'paused')
        with self.assertRaises(AssertionError):
            self.room(match,'action',{'token':tokens[1],'action':'resume'})
        self.assertEqual(self.room(match,'action',{'token':tokens[chair],'action':'resume'})['phase'],'running')
        with self.assertRaises(AssertionError):
            self.room(match, 'state', {'token': 'forged-token'})
        other, _, _, _ = self.fixture()
        with self.assertRaises(AssertionError):
            self.room(other, 'state', {'token': tokens[0]})

    def test_returning_debater_can_ready_without_resuming_paused_room(self):
        match, _, setup, tokens = self.fixture()
        self.ready(match, tokens)
        paused = self.room(match, 'action', {'action': 'pause'}, admin=True)
        login = self.room(match, 'login', {'code': setup['issuedCodes'][0]['code']})
        self.assertFalse(next(p for p in login['room']['people'] if p['key'] == login['room']['me'])['ready'])
        ready = self.room(match, 'action', {'token': login['token'], 'action': 'ready'})
        self.assertTrue(next(p for p in ready['people'] if p['key'] == ready['me'])['ready'])
        self.assertEqual(ready['phase'], 'paused')
        self.assertEqual(ready['remaining'], paused['remaining'])
        self.assertEqual(ready['index'], paused['index'])
        with self.assertRaises(AssertionError):
            self.room(match, 'action', {'token': login['token'], 'action': 'resume'})
        resumed = self.room(match, 'action', {'action': 'resume'}, admin=True)
        self.assertEqual(resumed['phase'], 'running')
        self.assertEqual(resumed['remaining'], paused['remaining'])

    def test_automatic_progress_and_dual_timer(self):
        match, _, _, tokens = self.fixture([{'label': 'Dual', 'duration': .1, 'isDualTimer': True}, {'label': 'End', 'duration': .1}])
        self.ready(match, tokens)
        time.sleep(.65)
        result = self.room(match, 'state', {'token': tokens[0]})
        self.assertEqual(result['phase'], 'running')
        self.assertEqual(result['index'], 2)
        self.assertEqual(result['segments'][2]['kind'], 'ballots')

    def test_reset_code_revokes_session_and_login_is_rate_limited(self):
        match, _, setup, tokens = self.fixture()
        person = setup['room']['people'][0]
        self.room(match, 'code', {'key': person['key'], 'code': 'cqh0099'}, admin=True)
        with self.assertRaises(AssertionError): self.room(match, 'state', {'token': tokens[0]})
        login = self.room(match, 'login', {'code': 'CQH0099'})
        self.assertEqual(login['room']['me'], person['key'])
        with self.assertRaises(AssertionError):
            self.room(match, 'code', {'key': setup['room']['people'][1]['key'], 'code': 'cqh0099'}, admin=True)
        for _ in range(10):
            with self.assertRaises(AssertionError): self.room(match, 'login', {'code': 'wrongcode'})
        with self.assertRaisesRegex(AssertionError, '429'):
            self.room(match, 'login', {'code': 'cqh0099'})

    def test_admin_only_config_and_live_roster_protection(self):
        match, config, _, tokens = self.fixture()
        with self.assertRaises(AssertionError): self.room(match, 'setup', config)
        with self.assertRaises(AssertionError): self.room(match, 'admin')
        self.ready(match, tokens)
        with self.assertRaises(AssertionError): self.update('matches', match, {'judgeIds': []})
        reset = self.room(match, 'action', {'action': 'reset'}, admin=True)
        self.assertEqual(reset['phase'], 'waiting')
        self.assertTrue(all(not p['ready'] for p in reset['people']))
        self.update('matches', match, {'judgeIds': []})
        with self.assertRaises(AssertionError): self.room(match, 'state', {'token': tokens[0]})

    def test_offline_ready_person_does_not_trigger_start(self):
        match, _, _, tokens = self.fixture()
        for token in tokens[:-1]:
            self.room(match, 'action', {'token': token, 'action': 'ready'})
        records = self.request('/api/collections/match_rooms/records?perPage=500')['items']
        record = next(r for r in records if r['matchId'] == match['id'])
        data = record['data']
        data['people'][0]['lastSeen'] = 0
        self.update('match_rooms', record, {'data': data})
        state = self.room(match, 'action', {'token': tokens[-1], 'action': 'ready'})
        self.assertEqual(state['phase'], 'waiting')
        self.assertFalse(state['people'][0]['online'])
        self.assertEqual(self.room(match, 'state', {'token': tokens[0]})['phase'], 'running')

    def test_audio_segments_and_restart_preserve_progress(self):
        match, config, _, _ = self.fixture()
        config['stepAudio'] = {'0': {'start': {'url': '/start.wav', 'seconds': .1}, 'end': {'url': '/end.wav', 'seconds': .1}}}
        self.room(match, 'setup', config, admin=True)
        configured = self.room(match, 'admin', admin=True)
        self.assertEqual([s['kind'] for s in configured['segments'][:3]], ['speech', 'timer', 'speech'])
        # Configuration revokes old sessions; issue a known test code for each person.
        tokens = []
        for i, person in enumerate(configured['people']):
            code = 'restart' + str(i)
            self.room(match, 'code', {'key': person['key'], 'code': code}, admin=True)
            tokens.append(self.room(match, 'login', {'code': code})['token'])
        self.ready(match, tokens)
        paused = self.room(match, 'action', {'action': 'pause'},admin=True)
        cls = type(self)
        args = cls.process.args
        cls.stop_server()
        cls.process = subprocess.Popen(args, stdout=cls.log, stderr=cls.log)
        cls.wait_for_server()
        resumed = self.room(match, 'state', {'token': tokens[0]})
        self.assertEqual(resumed['phase'], 'paused')
        self.assertEqual(resumed['remaining'], paused['remaining'])
        self.assertEqual(resumed['index'], paused['index'])

    def test_concurrent_ready_requests_do_not_lose_participants(self):
        match, _, _, tokens = self.fixture()
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(lambda token: self.room(match, 'action', {'token': token, 'action': 'ready'}), tokens))
            states = list(pool.map(lambda token: self.room(match, 'state', {'token': token}), tokens * 4))
        self.assertTrue(all(s['phase'] == 'running' for s in states))
        self.assertTrue(all(all(p['ready'] for p in s['people']) for s in states))

    def test_public_cannot_read_room_credentials(self):
        match, _, _, _ = self.fixture()
        with self.assertRaises(AssertionError):
            self.request('/api/collections/match_rooms/records', anonymous=True)
        info = self.room(match, 'info')
        self.assertEqual(set(info), {'configured', 'round', 'timerName'})

    def test_sound_checks_wait_for_correct_person_and_reject_stale_clicks(self):
        match, config, _, _ = self.fixture()
        plan = self.room(match, 'plan', config, admin=True)
        config.update(soundChecksEnabled=True, autoAnnouncements=True,
            checkAudio={c['key']: {'url': '/check.wav', 'seconds': .01} for c in plan['checks']},
            stepAudio={'0': {'start': {'url': '/start.wav', 'seconds': .01}, 'end': {'url': '/end.wav', 'seconds': .01}}})
        configured = self.room(match, 'setup', config, admin=True)['room']
        tokens = [self.room(match, 'login', {'code': c['code']})['token'] for c in configured['codes']]
        self.ready(match, tokens)
        for i, check in enumerate(plan['checks']):
            time.sleep(.04)
            state = self.room(match, 'state', {'token': tokens[0]})
            index = state['index']
            self.assertEqual(index, i * 2 + 1)
            self.assertEqual(state['segments'][index]['kind'], 'check')
            time.sleep(.04)
            self.assertEqual(self.room(match, 'state', {'token': tokens[0]})['index'], index)
            target = next(j for j, person in enumerate(state['people']) if
                person['key'] == check.get('targetKey') or (check.get('targetSide') and person.get('side') == check['targetSide']))
            wrong = next(j for j, person in enumerate(state['people']) if j != target and person['role'] != 'chairman')
            with self.assertRaises(AssertionError):
                self.room(match, 'action', {'token': tokens[wrong], 'action': 'check_complete', 'index': index})
            self.room(match, 'action', {'token': tokens[target], 'action': 'check_complete', 'index': index})
            with self.assertRaises(AssertionError):
                self.room(match, 'action', {'token': tokens[target], 'action': 'check_complete', 'index': index})
        time.sleep(.3)
        state = self.room(match, 'state', {'token': tokens[0]})
        self.assertEqual(state['segments'][state['index']]['kind'], 'timer')

    def test_persistent_codes_are_admin_only_and_original_code_keeps_session(self):
        match, _, setup, tokens = self.fixture()
        issued = setup['issuedCodes']
        admin = self.room(match, 'admin', admin=True)
        self.assertEqual(admin['codes'], issued)
        guest = self.room(match, 'state', {'token': tokens[0]})
        self.assertFalse(guest.get('codes'))
        self.assertNotIn('encryptedCode', json.dumps(guest))
        self.ready(match, tokens)
        self.room(match, 'action', {'action': 'pause'},admin=True)
        self.room(match, 'code', {'key': issued[0]['key'], 'code': issued[0]['code']}, admin=True)
        state = self.room(match, 'state', {'token': tokens[0]})
        self.assertTrue(state['people'][0]['ready'])
        self.assertEqual(state['phase'], 'paused')
        self.assertEqual(self.room(match, 'admin', admin=True)['codes'], issued)

    def test_image_schedule_and_speaker_announcements(self):
        timer = self.request('/api/collections/timers/records/ada2026voice001')
        steps = timer['timerSteps']
        self.assertEqual([s['duration'] for s in steps], [1200,120,150,120,150,150,150,180,180,180,240])
        self.assertTrue(steps[7]['isDualTimer'])
        self.assertTrue(steps[-1]['optional'])
        match, _, _, _ = self.fixture()
        plan = self.room(match, 'plan', {'timerId': timer['id']}, admin=True)
        self.assertEqual(plan['steps'][0]['speakerKey'], '')
        self.assertIn('Room member 0', plan['steps'][1]['text'])
        self.assertIn('时间2分钟', plan['steps'][1]['text'])
        self.assertIn('双方各3分钟', plan['steps'][7]['text'])

    def test_tts_generates_public_playable_wav_with_private_admin_creation(self):
        import io
        import wave
        import urllib.request
        import sys
        import shutil
        if sys.platform != 'darwin' and not shutil.which('espeak-ng'):
            self.skipTest('No local Mandarin speech engine')
        body = {'text': '正方试音。'}
        with self.assertRaises(AssertionError):
            self.request('/api/room-audio/tts', 'POST', body, anonymous=True)
        clip = self.request('/api/room-audio/tts', 'POST', body)
        self.assertGreater(clip['seconds'], 0)
        with urllib.request.urlopen(self.url + clip['url']) as response:
            audio = response.read()
        with wave.open(io.BytesIO(audio)) as wav:
            self.assertAlmostEqual(wav.getnframes() / wav.getframerate(), clip['seconds'], places=2)
        self.assertEqual(clip, self.request('/api/room-audio/tts', 'POST', body))
        with self.assertRaises(AssertionError):
            self.request('/api/collections/room_audio/records', anonymous=True)

    def test_debaters_prepare_without_chair_and_wait_for_judges(self):
        match, config, _, _ = self.fixture([{'label': '备赛时间', 'duration': .06}, {'label': '正方立论', 'duration': 60}])
        config.update(prepFirst=True)
        room = self.room(match, 'setup', config, admin=True)['room']
        tokens = [self.room(match, 'login', {'code': c['code']})['token'] for c in room['codes']]
        self.assertEqual(self.ready(match, tokens[:2])['phase'], 'running')
        time.sleep(.1)
        state = self.room(match, 'state', {'token': tokens[0]})
        self.assertEqual(state['segments'][state['index']]['kind'], 'gate')
        status = self.request('/api/match-room/status', 'POST', {'ids':[match['id']]}, anonymous=True)[match['id']]
        self.assertTrue(status['waitingForJudges'])
        self.room(match, 'action', {'action':'ready','token':tokens[3]})
        state = self.room(match, 'state', {'token':tokens[0]})
        self.assertEqual(state['segments'][state['index']]['label'], '正方立论')
        self.assertFalse(state['people'][2]['ready'])
        self.room(match, 'action', {'action':'pause'},admin=True)
        status = self.request('/api/match-room/status', 'POST', {'ids':[match['id']]}, anonymous=True)[match['id']]
        self.assertEqual(status['phase'], 'paused')
        self.assertEqual(status['pausedBy'], '管理员')
        self.assertNotIn('codes', status)
        self.assertNotIn('people', status)

    def test_ai_chair_replay_keeps_full_debater_time(self):
        match, config, _, _ = self.fixture([{'label':'正方发言', 'duration':30}])
        self.update('matches', match, {'chairmanId':''})
        clip = {'url':'/sounds/ai-chair/opening.wav', 'seconds':1}
        config.update(autoAnnouncements=True, stepAudio={'0': {'start':clip, 'end':clip}})
        room = self.room(match, 'setup', config, admin=True)['room']
        tokens = [self.room(match,'login',{'code':c['code']})['token'] for c in room['codes']]
        started = self.ready(match,tokens)
        self.assertTrue(started['aiChair'])
        self.assertFalse(any(p['role']=='chairman' for p in started['people']))
        replay = {'action':'replay','index':0}
        with self.assertRaises(AssertionError): self.room(match,'action',{**replay,'token':tokens[0]})
        self.room(match,'action',{'action':'pause'},admin=True)
        repeated = self.room(match,'action',replay,admin=True)
        self.assertEqual((repeated['phase'],repeated['index'],repeated['remaining'],repeated['speechReplay']), ('running',0,1000,1))
        time.sleep(1.1)
        state = self.room(match,'state',{'token':tokens[0]})
        self.assertEqual(state['segments'][state['index']]['kind'],'timer')
        self.assertGreater(state['remaining'],29000)
        with self.assertRaises(AssertionError): self.room(match,'action',replay,admin=True)

    def test_chair_script_template_and_no_chair_roster(self):
        match, config, _, _ = self.fixture()
        self.update('matches', match, {'chairmanId':'', 'topicId':'人工智能是否促进创造力'})
        config.update(timerId='9kwcwwbcuajs3i1', prepFirst=True, soundChecksEnabled=True, autoAnnouncements=True)
        plan = self.room(match, 'plan', config, admin=True)
        self.assertTrue(plan['chairProgram'])
        self.assertIn('人工智能是否促进创造力', plan['steps'][0]['text'])
        self.assertIn('Room member 1', plan['steps'][2]['text'])
        self.assertFalse(any(c['key']=='results' for c in plan['cues']))
        clip = {'url':'/test.wav','seconds':.01}
        config['checkAudio']={c['key']:clip for c in plan['checks']}
        config['cueAudio']={c['key']:clip for c in plan['cues']}
        config['stepAudio']={str(c['index']):{'start':clip,'end':clip} for c in plan['steps']}
        state = self.room(match, 'setup', config, admin=True)['room']
        kinds = [s['kind'] for s in state['segments']]
        self.assertNotIn('music', kinds)
        self.assertIn('ballots', kinds)
        self.assertTrue(any(s.get('resultPart') == 'final' for s in state['segments']))
        self.assertEqual(kinds[:4], ['speech','timer','speech','gate'])
        self.assertTrue(any(s.get('buttonLabel')=='已开启会议录制' for s in state['segments']))

    def test_prepare_program_preserves_live_session_until_reset(self):
        match, config, setup, tokens = self.fixture()
        self.ready(match, tokens)
        paused = self.room(match, 'action', {'action':'pause'},admin=True)
        timer = self.create('timers', {'name':'Prepared replacement', 'timerSteps':[{'label':'备赛时间','duration':1200}]})
        config.update(timerId=timer['id'], prepFirst=True)
        staged = self.room(match, 'prepare', config, admin=True)['room']
        self.assertEqual(staged['phase'], 'paused')
        self.assertEqual(staged['timerId'], setup['room']['timerId'])
        self.assertEqual(staged['remaining'], paused['remaining'])
        self.assertEqual(staged['pendingConfig']['timerId'], timer['id'])
        self.assertEqual(self.room(match, 'state', {'token':tokens[0]})['phase'], 'paused')
        active = self.room(match, 'action', {'action':'reset'}, admin=True)
        self.assertEqual(active['timerId'], timer['id'])
        self.assertEqual(active['phase'], 'waiting')
        self.assertEqual(active['codes'], setup['room']['codes'])
        self.assertEqual(self.room(match, 'state', {'token':tokens[0]})['phase'], 'waiting')

    def test_optional_data_check_requires_judge_to_skip(self):
        match, config, _, _ = self.fixture()
        config.update(timerId='9kwcwwbcuajs3i1', prepFirst=True, autoAnnouncements=True)
        plan = self.room(match, 'plan', config, admin=True)
        clip = {'url':'/test.wav','seconds':.01}
        config['cueAudio']={c['key']:clip for c in plan['cues']}
        config['stepAudio']={str(c['index']):{'start':clip,'end':clip} for c in plan['steps']}
        state = self.room(match, 'setup', config, admin=True)['room']
        tokens = [self.room(match,'login',{'code':c['code']})['token'] for c in state['codes']]
        self.ready(match,tokens)
        records=self.request('/api/collections/match_rooms/records?perPage=500')['items']
        record=next(r for r in records if r['matchId']==match['id'])
        data=record['data']; index=next(i for i,s in enumerate(data['segments']) if s['kind']=='decision')
        data.update(index=index, remaining=0, tickAt=int(time.time()*1000))
        self.update('match_rooms',record,{'data':data})
        with self.assertRaises(AssertionError):
            self.room(match,'action',{'token':tokens[0],'action':'skip_optional','index':index})
        skipped=self.room(match,'action',{'token':tokens[3],'action':'skip_optional','index':index})
        self.assertEqual(skipped['segments'][skipped['index']]['label'],'等待评审结果')
        self.update('match_rooms',record,{'data':data})
        requested=self.room(match,'action',{'token':tokens[0],'action':'run_optional','index':index})
        self.assertEqual(requested['segments'][requested['index']]['kind'],'timer')
        self.assertEqual(requested['remaining'],240000)


if __name__ == '__main__': unittest.main()
