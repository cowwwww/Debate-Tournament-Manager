"""Generate and stage the chair script for a selected local match without resetting it."""
import json
from pathlib import Path
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[1]

def prepare(match_id, timer_id='9kwcwwbcuajs3i1'):
    env = {}
    for line in (ROOT / '.env.local').read_text().splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            key, value = line.split('=', 1)
            env[key.strip()] = value.strip().strip('\"\'')
    base = env.get('POCKETBASE_URL', 'http://127.0.0.1:8090').rstrip('/')
    token = ''
    def request(path, data):
        req = urllib.request.Request(base + path, data=json.dumps(data).encode(), headers={'Content-Type':'application/json','Authorization':token})
        with urllib.request.urlopen(req, timeout=90) as response:
            return json.load(response)
    token = request('/api/admins/auth-with-password', {'identity':env['PB_ADMIN_EMAIL'], 'password':env['PB_ADMIN_PASSWORD']})['token']
    config = {'timerId':timer_id, 'prepFirst':True, 'soundChecksEnabled':True, 'autoAnnouncements':True, 'includeOptional':True, 'checkAudio':{}, 'cueAudio':{}, 'stepAudio':{}}
    plan = request(f'/api/match-room/{match_id}/plan', config)
    def voice(text):
        clip = request('/api/room-audio/tts', {'text':text})
        clip['source'] = 'auto'
        return clip
    for item in plan['checks']:
        config['checkAudio'][item['key']] = voice(item['text'])
        print('Generated:', item['label'], flush=True)
    for item in plan['steps']:
        config['stepAudio'][str(item['index'])] = {'start':voice(item['text']), 'end':voice(item['endText'])}
        print('Generated:', item['label'], flush=True)
    for item in plan['cues']:
        config['cueAudio'][item['key']] = voice(item['text'])
        print('Generated:', item['label'], flush=True)
    room = request(f'/api/match-room/{match_id}/prepare', config)['room']
    print('Program saved. Current room phase:', room['phase'], 'pending:', bool(room.get('pendingConfig')), flush=True)

if __name__ == '__main__':
    prepare(sys.argv[1])
