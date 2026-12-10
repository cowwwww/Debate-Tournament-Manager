function plan(timer, people, options, context = {}) {
  const timerSteps = JSON.parse(timer.getString('timerSteps') || '[]');
  const checks = [
    { key: 'side:A', label: '正方试音', targetSide: 'A', text: '正方试音。请正方队员依次检查麦克风，试音结束后请按试音结束按钮。' },
    { key: 'side:B', label: '反方试音', targetSide: 'B', text: '反方试音。请反方队员依次检查麦克风，试音结束后请按试音结束按钮。' },
    ...people.filter(p => p.role === 'judge').map(p => ({ key: p.key, targetKey: p.key,
      label: `${p.name}${p.role === 'chairman' ? '主席' : '评委'}试音`,
      text: `请${p.name}${p.role === 'chairman' ? '主席' : '评委'}试音。试音结束后请按试音结束按钮。` })),
  ];
  for (const check of checks) {
    const custom = options.checkAudio?.[check.key];
    if (custom?.text && custom.source !== 'auto') check.text = custom.text;
  }
  const render = (text, speaker) => String(text || '').replace(/\{赛事\}/g, context.tournamentName || timer.getString('name')).replace(/\{辩题\}/g, context.topic || '请以组委公布的辩题为准').replace(/\{发言人\}/g, speaker?.name || '');
  const steps = timerSteps.map((step, index) => {
    const requested = options.stepSpeakers?.[index];
    const speaker = requested === '' ? null : requested ? people.find(p => p.key === requested && p.role === 'member') :
      step.speakerSide && step.speakerPosition ? people.find(p => p.side === step.speakerSide && p.position === step.speakerPosition) : null;
    const minutes = Math.floor(step.duration / 60), seconds = step.duration % 60;
    const durationText = `${minutes ? `${minutes}分钟` : ''}${seconds ? `${seconds}秒` : ''}`;
    const custom = options.stepAudio?.[index];
    return { index, label: step.label || step.title, duration: step.duration, dual: !!step.isDualTimer,
      speakerKey: speaker?.key || '', optional: !!step.optional || ((timerSteps[0]?.program === 'ada1v1-2027' || timer.id === '9kwcwwbcuajs3i1') && /数据检验/.test(step.label)),
      text: custom?.start?.text && custom.start.source !== 'auto' ? custom.start.text :
        step.startText ? render(step.startText, speaker) : `${step.label || step.title}。${speaker ? `请${speaker.name}开始发言，` : '本环节现在开始，'}${step.isDualTimer ? '双方各' : '时间'}${durationText}。`,
      endText: custom?.end?.text && custom.end.source !== 'auto' ? custom.end.text : step.endText ? render(step.endText, speaker) : `${step.label || step.title}，时间到。`,
    };
  });
  const chairProgram = timerSteps[0]?.program === 'ada1v1-2027';
  const cues = chairProgram ? require(`${__hooks}/lib/chairScript.js`).cues(people, context).map(cue => ({ ...cue, text: options.cueAudio?.[cue.key]?.source !== 'auto' && options.cueAudio?.[cue.key]?.text || cue.text })) : [];
  return { people, checks, steps, cues, chairProgram };
}
module.exports = { plan };
