from concurrent.futures import ThreadPoolExecutor
from test_judge_sync import PocketBaseTestCase


class BracketTests(PocketBaseTestCase):
    def fixture(self, count=8, bracket_type='single_elimination'):
        event = self.create('tournaments', {'title': 'Bracket regression', 'name': 'Bracket regression', 'playersPerTeam': 1})
        teams = [self.create('registrations', {'tournamentId': event['id'], 'teamName': f'Debater {i + 1}', 'status': 'approved'}) for i in range(count)]
        self.request(f'/api/brackets/{event["id"]}/generate', 'POST', {'teamIds': [t['id'] for t in teams], 'bracketType': bracket_type})
        return event, teams

    def matches(self, event):
        records = self.request('/api/collections/matches/records?perPage=500')['items']
        return sorted([m for m in records if m['tournamentId'] == event['id']], key=lambda m: (m['round'], m['bracketPosition']))

    def test_eight_debaters_complete_all_rounds_from_scores(self):
        event, teams = self.fixture()
        judges = [self.create('judges', {'fullName': 'Score judge', 'status': 'approved'}) for _ in range(3)]
        self.assertEqual(len(self.matches(event)), 4)
        for round_number, count in [(1, 4), (2, 2), (3, 1)]:
            current = [m for m in self.matches(event) if m['round'] == f'第{round_number}轮']
            self.assertEqual(len(current), count)
            winners = []
            for index, match in enumerate(current):
                self.update('matches', match, {'judgeIds': [j['id'] for j in judges], 'topicId': 'Edited topic', 'meetingNumber': '123456', 'scheduledAt': '2026-10-01 10:00'})
                public = self.request('/api/collections/matches/records/' + match['id'], anonymous=True)
                self.assertEqual(public['meetingNumber'], '123456')
                self.assertEqual(public['topicId'], 'Edited topic')
                for i, judge in enumerate(judges):
                    self.create('judge_scores', {'matchId': match['id'], 'judgeId': judge['id'], 'tournamentId': event['id'],
                        'sideAId': match['sideAId'], 'sideBId': match['sideBId'], 'sideAScore': 70 if index % 2 else 90,
                        'sideBScore': 80, 'status': 'submitted'})
                    saved = self.request('/api/collections/matches/records/' + match['id'])
                    if i < 2: self.assertEqual(saved['result'], '')
                winners.append(match['sideBId'] if index % 2 else match['sideAId'])
            if count > 1:
                next_round = [m for m in self.matches(event) if m['round'] == f'第{round_number + 1}轮']
                self.assertEqual([t for m in next_round for t in [m['sideAId'], m['sideBId']]], winners)
                with self.assertRaises(AssertionError): self.update('matches', current[0], {'result': '反方胜'})
        self.assertEqual(len(self.matches(event)), 7)
        self.assertTrue(all(m['status'] == 'completed' for m in self.matches(event)))
        for _ in range(2): self.request(f'/api/brackets/{event["id"]}/advance', 'POST', {})
        self.assertEqual(len(self.matches(event)), 7)

    def test_concurrent_results_generate_only_one_next_round(self):
        event, _ = self.fixture()
        current = self.matches(event)
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(lambda m: self.update('matches', m, {'result': '正方胜'}), current))
        self.assertEqual(len(self.matches(event)), 6)
        with self.assertRaises(AssertionError):
            self.request(f'/api/brackets/{event["id"]}/generate', 'POST', {'teamIds': [current[0]['sideAId'], current[0]['sideBId']]})

    def test_byes_round_robin_and_ties(self):
        event, _ = self.fixture(5)
        current = self.matches(event)
        self.assertEqual(len(current), 4)
        self.assertEqual(sum(m['result'] == '轮空晋级' for m in current), 3)
        contested = next(m for m in current if m['sideBId'])
        self.update('matches', contested, {'result': '平局'})
        self.assertEqual(len(self.matches(event)), 4)
        self.update('matches', contested, {'result': '反方胜'})
        self.assertEqual(len(self.matches(event)), 6)
        robin, _ = self.fixture(3, 'round_robin')
        self.assertEqual(len(self.matches(robin)), 3)
        for match in self.matches(robin): self.update('matches', match, {'result': '正方胜'})
        self.assertEqual(len(self.matches(robin)), 3)

    def test_tournament_scope_and_anonymous_writes(self):
        event, teams = self.fixture(2)
        other, other_teams = self.fixture(2)
        judge = self.create('judges', {'fullName': 'Scoped judge', 'judgeTypes': ['随队评委'], 'tournamentId': other['id']})
        match = self.matches(event)[0]
        with self.assertRaises(AssertionError): self.update('matches', match, {'judgeIds': [judge['id']]})
        judge = self.update('judges', judge, {'tournamentId': event['id'], 'teamId': teams[0]['id']})
        with self.assertRaises(AssertionError): self.update('matches', match, {'judgeIds': [judge['id']]})
        with self.assertRaises(AssertionError): self.create('judge_scores', {'matchId': match['id'], 'sideAScore': 100}, anonymous=True)
        with self.assertRaises(AssertionError): self.request('/api/collections/matches/records/' + match['id'], 'PATCH', {'result': '正方胜'}, anonymous=True)
        with self.assertRaises(AssertionError): self.request(f'/api/brackets/{event["id"]}/advance', 'POST', {}, anonymous=True)
