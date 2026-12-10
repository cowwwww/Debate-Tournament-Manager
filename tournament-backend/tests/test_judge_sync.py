"""Regression tests against an isolated copy of the local PocketBase database."""
import json
from pathlib import Path
import socket
import sqlite3
import subprocess
import tempfile
import time
import unittest
import uuid
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[2]


class PocketBaseTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='ada-judge-sync-')
        cls.addClassCleanup(cls.temp.cleanup)
        data = Path(cls.temp.name) / 'data'
        data.mkdir()
        source = sqlite3.connect(ROOT / 'pocketbase/pb_data/data.db')
        target = sqlite3.connect(data / 'data.db')
        source.backup(target)
        source.close()
        target.close()
        env = {}
        for line in (ROOT / '.env.local').read_text().splitlines():
            if '=' in line and not line.lstrip().startswith('#'):
                key, value = line.split('=', 1)
                env[key.strip()] = value.strip().strip('\"\'')
        flags = [f'--dir={data}', f'--migrationsDir={ROOT / "pocketbase/pb_migrations"}',
                 f'--hooksDir={ROOT / "pocketbase/pb_hooks"}', '--automigrate=false', '--hooksWatch=false']
        binary = str(ROOT / 'pocketbase/pocketbase')
        cls.log = open(Path(cls.temp.name) / 'server.log', 'w+')
        cls.addClassCleanup(cls.log.close)
        subprocess.run([binary, 'migrate', 'up', *flags], check=True, stdout=cls.log, stderr=cls.log)
        with socket.socket() as port:
            port.bind(('127.0.0.1', 0))
            address = port.getsockname()[1]
        cls.url = f'http://127.0.0.1:{address}'
        cls.process = subprocess.Popen([binary, 'serve', f'--http=127.0.0.1:{address}', *flags],
                                       stdout=cls.log, stderr=cls.log)
        cls.addClassCleanup(cls.stop_server)
        cls.token = ''
        cls.wait_for_server()
        cls.token = cls.request('/api/admins/auth-with-password', 'POST', {
            'identity': env['PB_ADMIN_EMAIL'], 'password': env['PB_ADMIN_PASSWORD']})['token']

    @classmethod
    def wait_for_server(cls):
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if cls.process.poll() is not None:
                cls.log.seek(0)
                raise RuntimeError(cls.log.read())
            try:
                cls.request('/api/health')
                return
            except OSError:
                time.sleep(.1)
        raise RuntimeError('Timed out waiting for the isolated PocketBase server')

    @classmethod
    def stop_server(cls):
        cls.process.terminate()
        cls.process.wait(timeout=10)

    @classmethod
    def request(cls, path, method='GET', data=None, anonymous=False):
        headers = {'Content-Type': 'application/json'}
        if cls.token and not anonymous:
            headers['Authorization'] = cls.token
        req = urllib.request.Request(cls.url + path, method=method, headers=headers,
                                     data=None if data is None else json.dumps(data).encode())
        try:
            with urllib.request.urlopen(req, timeout=90 if path == '/api/room-audio/tts' or path.endswith('/prepare-results') else 10) as response:
                return None if response.status == 204 else json.load(response)
        except urllib.error.HTTPError as error:
            body = json.load(error)
            raise AssertionError(f'{method} {path}: {error.code}: {body}') from None

    def create(self, collection, data, anonymous=False):
        return self.request(f'/api/collections/{collection}/records', 'POST', data, anonymous)

    def update(self, collection, record, changes):
        return self.request(f'/api/collections/{collection}/records/{record["id"]}', 'PATCH', changes)

    def elapse_feedback(self, match):
        room=next(r for r in self.request('/api/collections/match_rooms/records?perPage=500')['items'] if r['matchId']==match['id'])
        data=room['data']
        self.assertTrue(data['segments'][data['index']]['feedback'])
        data['tickAt'] -= 300001
        self.update('match_rooms',room,{'data':data})

    def judges(self, member):
        records = self.request('/api/collections/judges/records?perPage=500')['items']
        return [record for record in records if record.get('sourceMemberId') == member['id']]

    def apply(self, event_id, name, detail=None):
        return self.request(f'/api/tournaments/{event_id}/register', 'POST', {
            'requestId': str(uuid.uuid4()), 'teamName': name,
            'members': [{'name': name}], 'detail': detail or {},
        }, anonymous=True)

    def team(self, name):
        return self.create('registrations', {'tournamentId': 'test-tournament', 'teamName': name, 'status':'approved'})

    def member(self, team, name, role='accompanying_judge', **extra):
        return self.create('team_members', {'registrationId': team['id'], 'tournamentId': 'test-tournament',
            'name': name, 'role': role, 'contact': 'test-contact', 'experience': 'Test resume', **extra})


class AccompanyingJudgeSyncTests(PocketBaseTestCase):
    def test_multiple_judges_same_team_and_repeated_sync(self):
        team = self.team('Multiple judges test')
        first = self.member(team, 'Test judge one')
        second = self.member(team, 'Test judge two')
        self.assertEqual(len(self.judges(first)), 1)
        self.assertEqual(len(self.judges(second)), 1)
        self.assertNotEqual(self.judges(first)[0]['id'], self.judges(second)[0]['id'])
        for _ in range(3):
            self.update('team_members', first, {'name': first['name']})
        self.assertEqual(len(self.judges(first)), 1)

    def test_role_removal_clears_stale_roles_and_preserves_history(self):
        team = self.team('Role transition test')
        member = self.member(team, 'Role transition judge', roles=['accompanying_judge'])
        judge = self.judges(member)[0]
        self.update('judges', judge, {'judgeTypes': ['随队评委', '外聘评委'], 'obligationsLeft': 1})
        member = self.update('team_members', member, {'role': 'member'})
        self.assertEqual(member['roles'], ['member'])
        retired = self.judges(member)[0]
        self.assertEqual(retired['judgeTypes'], ['外聘评委'])
        self.assertEqual(retired['teamId'], '')
        self.update('team_members', member, {'role': '随评'})
        rejoined = self.judges(member)[0]
        self.assertEqual(rejoined['id'], judge['id'])
        self.assertEqual(rejoined['obligationsLeft'], 1)
        self.assertCountEqual(rejoined['judgeTypes'], ['随队评委', '外聘评委'])

    def test_multi_role_and_profile_edits(self):
        team = self.team('Multi role test')
        member = self.member(team, 'Multi role judge', role='leader', roles=['leader', 'accompanying_judge'])
        self.assertEqual(len(self.judges(member)), 1)
        self.update('team_members', member, {'name': 'Renamed judge', 'contact': 'new-contact', 'experience': 'Updated resume'})
        judge = self.judges(member)[0]
        self.assertEqual((judge['fullName'], judge['phone'], judge['experience']), ('Renamed judge', 'new-contact', 'Updated resume'))
        self.update('registrations', team, {'teamName': 'Renamed team'})
        self.assertEqual(self.judges(member)[0]['teamName'], 'Renamed team')

    def test_public_registration_materializes_and_syncs_judge(self):
        details = {'members': [], 'accompanyingJudge': {'columns': {
            'member_name': 'Public registration judge', 'member_phone': 'test-phone', 'member_school': 'Test school'},
            'resume': 'Public judge resume'}}
        event = self.create('tournaments', {'name':'Signup test', 'title':'Signup test', 'playersPerTeam':1})
        team = self.apply(event['id'], 'Public test team', details)
        members = self.request('/api/collections/team_members/records?perPage=500')['items']
        linked = [member for member in members if member.get('registrationJudgeSource') == team['id']]
        self.assertEqual(len(linked), 1)
        self.assertEqual(linked[0]['role'], 'accompanying_judge')
        judge = self.judges(linked[0])[0]
        self.assertEqual(judge['experience'], 'Public judge resume')
        self.assertEqual(judge['teamName'], 'Public test team')
        self.update('team_members', linked[0], {'role': 'member', 'roles': ['member']})
        self.assertNotIn('随队评委', self.judges(linked[0])[0]['judgeTypes'])

    def test_participation_is_independent_of_roles_and_judge_sync(self):
        team = self.team('Participation test')
        for role in ['leader', 'accompanying_judge']:
            member = self.member(team, 'Participation ' + role, role=role, isCompeting=False)
            enabled = self.update('team_members', member, {'isCompeting': True})
            self.assertTrue(enabled['isCompeting'])
            self.assertEqual(enabled['role'], role)
            disabled = self.update('team_members', member, {'isCompeting': False})
            self.assertFalse(disabled['isCompeting'])
            if role == 'accompanying_judge':
                self.assertIn('随队评委', self.judges(member)[0]['judgeTypes'])
                self.assertEqual(len(self.judges(member)), 1)

    def test_registration_preserves_judge_participation_choice(self):
        for competing in [True, False]:
            details = {'accompanyingJudge': {'columns': {'member_name': 'Competing judge'},
                'isCompeting': competing, 'resume': 'Test'}}
            event = self.create('tournaments', {'name':'Signup test', 'title':'Signup test', 'playersPerTeam':4})
            self.create('form_configs', {'tournamentId': event['id'], 'title':'Team signup', 'fields':[{'type':'team_members'}], 'teamMemberRoles':[{'id':'member'}], 'minTeamMembers':1, 'maxTeamMembers':8, 'isActive':True, 'allowJudgeSelection':True})
            team = self.apply(event['id'], 'Choice test', details)
            members = self.request('/api/collections/team_members/records?perPage=500')['items']
            linked = [m for m in members if m.get('registrationJudgeSource') == team['id']]
            self.assertEqual(len(linked), 1)
            self.assertEqual(linked[0]['isCompeting'], competing)
            self.assertEqual(len(self.judges(linked[0])), 1)

    def test_same_name_different_teams_and_member_deletion(self):
        first = self.member(self.team('Same name team one'), 'Same name judge')
        second = self.member(self.team('Same name team two'), 'Same name judge')
        self.assertNotEqual(self.judges(first)[0]['id'], self.judges(second)[0]['id'])
        self.request(f'/api/collections/team_members/records/{first["id"]}', 'DELETE')
        self.assertNotIn('随队评委', self.judges(first)[0]['judgeTypes'])
        self.assertIn('随队评委', self.judges(second)[0]['judgeTypes'])


if __name__ == '__main__':
    unittest.main()
