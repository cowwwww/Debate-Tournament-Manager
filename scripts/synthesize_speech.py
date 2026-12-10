"""Generate speech with selectable Edge neural voices or the offline host voice."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import wave


VOICES = {'xiaoxiao': 'zh-CN-XiaoxiaoNeural', 'yunxi': 'zh-CN-YunxiNeural', 'xiaoyi': 'zh-CN-XiaoyiNeural'}


def synthesize(text, voice='system'):
    if voice not in {'system', *VOICES}:
        raise ValueError('Unsupported voice')
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 500:
        raise ValueError('Text must contain 1–500 characters')
    if voice != 'system':
        # Use a project-local environment, keeping system Python untouched.
        import importlib.util
        if importlib.util.find_spec('edge_tts') is None:
            runtime = Path(__file__).resolve().parents[1] / '.venv-speech/bin/python'
            if not runtime.exists():
                raise RuntimeError('Install scripts/speech-requirements.txt into .venv-speech')
            result = subprocess.run([str(runtime), str(Path(__file__).resolve()), text, voice], capture_output=True, text=True, check=True, timeout=70)
            return json.loads(result.stdout)
        import asyncio
        import edge_tts
        from mutagen.mp3 import MP3
        descriptor, output = tempfile.mkstemp(prefix='ada-voice-', suffix='.mp3')
        os.close(descriptor)
        try:
            async def generate():
                await edge_tts.Communicate(text, VOICES[voice], rate='-5%').save(output)
            asyncio.run(asyncio.wait_for(generate(), timeout=60))
            return {'path': output, 'seconds': MP3(output).info.length}
        except BaseException:
            Path(output).unlink(missing_ok=True)
            raise
    directory = Path(tempfile.mkdtemp(prefix='ada-speech-'))
    try:
        source = directory / 'speech.txt'
        source.write_text(text, encoding='utf-8')
        output = directory / 'speech.wav'
        if sys.platform == 'darwin':
            intermediate = directory / 'speech.aiff'
            subprocess.run(['/usr/bin/say', '-v', 'Tingting', '-r', '185', '-f', str(source), '-o', str(intermediate)], check=True, timeout=30, capture_output=True)
            subprocess.run(['/usr/bin/afconvert', '-f', 'WAVE', '-d', 'LEI16', str(intermediate), str(output)], check=True, timeout=15, capture_output=True)
        elif shutil.which('espeak-ng'):
            subprocess.run(['espeak-ng', '-v', 'cmn', '-s', '165', '-f', str(source), '-w', str(output)], check=True, timeout=30, capture_output=True)
        else:
            raise RuntimeError('Install espeak-ng on this host, or use recording/upload instead')
        with wave.open(str(output)) as audio:
            seconds = audio.getnframes() / audio.getframerate()
        descriptor, path = tempfile.mkstemp(prefix='ada-voice-', suffix='.wav')
        os.close(descriptor)
        shutil.copyfile(output, path)
        return {'path': path, 'seconds': seconds}
    finally:
        shutil.rmtree(directory)


if __name__ == '__main__':
    print(json.dumps(synthesize(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'system'), ensure_ascii=True))
