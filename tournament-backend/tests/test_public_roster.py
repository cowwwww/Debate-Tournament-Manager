import unittest
from test_judge_sync import PocketBaseTestCase

class PublicRosterTests(PocketBaseTestCase):
    def test_only_scheduled_names_are_public(self):
        event = self.create('tournaments', {'name':'Public roster test', 'title':'Public roster test'})
        team = self.create('registrations', {'tournamentId':event['id'], 'teamName':'公开选手', 'status':'approved'})
        member = self.member(team, '公开姓名', role='member')
        self.member(team, '未上场的私人姓名', role='member')
        self.create('matches', {'tournamentId':event['id'], 'round':'第1轮', 'sideAId':team['id'], 'sideACompetingMembers':[member['id']]})
        result = self.request('/api/tournaments/'+event['id']+'/roster', anonymous=True)
        self.assertEqual(result['registrations'], [{'id':team['id'], 'teamName':'公开选手'}])
        self.assertEqual(result['members'], [{'id':member['id'], 'registrationId':team['id'], 'name':'公开姓名'}])
        other = self.create('tournaments', {'name':'Other event', 'title':'Other event'})
        self.assertEqual(self.request('/api/tournaments/'+other['id']+'/roster', anonymous=True), {'registrations':[], 'members':[]})

if __name__ == '__main__': unittest.main()
