import uuid
from test_judge_sync import PocketBaseTestCase

class CrmConsistencyTests(PocketBaseTestCase):
    def event(self):
        return self.create('tournaments', {'name':'CRM regression', 'title':'CRM regression', 'playersPerTeam':1})

    def test_atomic_signup_retry_closed_and_raw_write(self):
        tid = self.event()['id']
        path = f'/api/tournaments/{tid}/register'
        body = {'requestId':str(uuid.uuid4()), 'members':[{'name':'Debater'}], 'files':{'resumes':{'filename':'demo.pdf','base64':'JVBERg=='}}}
        team = self.request(path,'POST',body,anonymous=True)
        self.assertEqual(self.request(path,'POST',body,anonymous=True),team)
        roster = self.request('/api/collections/team_members/records?filter=registrationId%3D%22'+team['id']+'%22')['items']
        self.assertEqual([r['name'] for r in roster], ['Debater'])
        attachment = self.request('/api/collections/application_files/records')['items'][0]
        self.assertEqual(attachment['registrationId'], team['id'])
        with self.assertRaises(AssertionError): self.request('/api/collections/application_files/records/'+attachment['id'], anonymous=True)
        with self.assertRaises(AssertionError):
            self.create('team_members', {'registrationId':team['id'], 'name':'Injected'}, anonymous=True)
        self.update('tournaments', {'id':tid}, {'status':'completed'})
        with self.assertRaises(AssertionError):
            self.apply(tid,'Late entrant')
        self.request('/api/registration/'+team['id'],'DELETE')
        with self.assertRaises(AssertionError):
            self.request('/api/collections/team_members/records/'+roster[0]['id'])
        with self.assertRaises(AssertionError):
            self.request('/api/collections/application_files/records/'+attachment['id'])

    def test_scoped_names_contacts_and_assignments(self):
        event, other = self.event(), self.event()
        teams = [self.apply(event['id'],name) for name in ('One','Two')]
        for t in teams: self.update('registrations',t,{'status':'approved'})
        self.request('/api/brackets/'+event['id']+'/generate','POST',{'teamIds':[t['id'] for t in teams]})
        match = self.request('/api/collections/matches/records?filter=tournamentId%3D%22'+event['id']+'%22')['items'][0]
        judge = self.create('judges',{'fullName':'External','tournamentId':event['id'],'phone':'private-number','status':'approved'})
        foreign = self.create('judges',{'fullName':'Other','tournamentId':other['id'],'status':'approved'})
        with self.assertRaises(AssertionError): self.update('matches',match,{'judgeIds':[foreign['id']]})
        self.update('matches',match,{'judgeIds':[judge['id']]})
        with self.assertRaises(AssertionError): self.request('/api/collections/judges/records/'+judge['id'],anonymous=True)
        directory = self.request('/api/judge-directory?id='+judge['id'],anonymous=True)
        self.assertEqual(directory[0]['fullName'],'External')
        self.assertNotIn('phone',directory[0])
        scoped = self.request('/api/judge-directory?tournamentId='+event['id'],anonymous=True)
        self.assertEqual([j['id'] for j in scoped],[judge['id']])
        with self.assertRaises(AssertionError): self.update('registrations',teams[0],{'status':'rejected'})
        with self.assertRaises(AssertionError): self.request('/api/registration/'+teams[1]['id'],'DELETE')
        score = {'tournamentId':event['id'],'sideAId':match['sideAId'],'sideBId':match['sideBId'],'matchId':match['id'],'judgeId':judge['id'],'sideAScore':3,'sideBScore':0,'status':'submitted'}
        with self.assertRaises(AssertionError):
            self.create('judge_scores', {k:v for k,v in score.items() if k != 'sideBScore'})
        submitted = self.create('judge_scores',score)
        with self.assertRaises(AssertionError):
            self.update('judge_scores', submitted, {'sideBScore': ''})
        with self.assertRaises(AssertionError): self.create('judge_scores',score)
        tasks=self.request('/api/collections/judge_assignments/records?filter=matchId%3D%22'+match['id']+'%22')['items']
        self.assertEqual([(task['judgeId'],task['status']) for task in tasks],[(judge['id'],'submitted')])
        self.assertEqual(self.request('/api/collections/tournaments/records/'+event['id'])['status'],'completed')

    def test_tied_ballot_requires_ruling_and_preserves_votes(self):
        event = self.event()
        teams = [self.apply(event['id'],name) for name in ('One','Two')]
        for t in teams: self.update('registrations',t,{'status':'approved'})
        match = self.create('matches', {'tournamentId':event['id'], 'round':'第1轮','bracketType':'single_elimination',
            'sideAId':teams[0]['id'], 'sideBId':teams[1]['id'], 'result':'平局','resultSource':'ballots','voteResult':'3:3'})
        with self.assertRaises(AssertionError): self.update('matches', match, {'result':'正方胜'})
        ruled = self.update('matches',match,{'result':'正方胜', 'rulingReason':'模拟组委复核'})
        self.assertEqual(ruled['voteResult'],'3:3')
        with self.assertRaises(AssertionError): self.update('matches',match,{'result':'反方胜'})
