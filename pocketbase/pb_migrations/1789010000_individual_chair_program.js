migrate((db) => {
  const dao = new Dao(db);
  let timer;
  try { timer = dao.findRecordById('timers', '9kwcwwbcuajs3i1'); }
  catch { timer = new Record(dao.findCollectionByNameOrId('timers')); timer.setId('9kwcwwbcuajs3i1'); }
  timer.set('name', 'ADA个人即兴辩论赛-2027');
  timer.set('backgroundColor', '#ffffff'); timer.set('textColor', '#151515');
  timer.set('timerSteps', [
    { program: 'ada1v1-2027', label: '辩题公布，备赛时间', duration: 1200, startText: '欢迎来到{赛事}。本场辩题是：{辩题}。双方选手有20分钟备赛时间，请独立完成备赛。现在开始计时。', endText: '备赛时间结束。请辩手修改名片为正方或反方加姓名，评委修改名片为评委加姓名，观众修改为观众。请等待评委到场并准备。' },
    { label: '正方立论陈词', duration: 120, speakerSide: 'A', speakerPosition: 1, startText: '首先有请正方选手{发言人}进行立论陈词，时间为2分钟。', endText: '时间到。感谢正方选手的立论陈词。' },
    { label: '反方质询正方', duration: 150, speakerSide: 'B', speakerPosition: 1, startText: '下面进入反方质询正方环节。由反方选手{发言人}质询，正方回答。单边计时2分30秒，回答方仅限作答，不得反问。', endText: '时间到，本轮质询结束。请双方停止发言。感谢双方辩手。' },
    { label: '反方立论陈词', duration: 120, speakerSide: 'B', speakerPosition: 1, startText: '接下来有请反方选手{发言人}进行立论陈词，时间为2分钟。', endText: '时间到，请反方停止发言。感谢反方选手的立论陈词。' },
    { label: '正方质询反方', duration: 150, speakerSide: 'A', speakerPosition: 1, startText: '下面进入正方质询反方环节。由正方选手{发言人}质询，反方回答。单边计时2分30秒，回答方仅限作答，不得反问。', endText: '时间到，本轮质询结束。请双方停止发言。感谢双方。' },
    { label: '反方质询小结', duration: 150, speakerSide: 'B', speakerPosition: 1, startText: '接下来进入质询小结环节。有请反方选手{发言人}进行质询小结，时间为2分30秒。', endText: '时间到，请反方停止发言。感谢反方选手的质询小结。' },
    { label: '正方质询小结', duration: 150, speakerSide: 'A', speakerPosition: 1, startText: '有请正方选手{发言人}进行质询小结，时间为2分30秒。', endText: '时间到，请正方停止发言。感谢正方选手的质询小结。' },
    { label: '对辩环节', duration: 180, isDualTimer: true, startText: '下面进入对辩环节，双方各有3分钟发言时间。双方可围绕核心争议直接交锋，请注意发言秩序。由正方先行发言。', endText: '对辩环节结束，感谢双方。下面进入总结陈词环节。' },
    { label: '反方总结陈词', duration: 180, speakerSide: 'B', speakerPosition: 1, startText: '有请反方选手{发言人}进行总结陈词，时间为3分钟。', endText: '时间到，请反方停止发言。感谢反方选手的总结陈词。' },
    { label: '正方总结陈词', duration: 180, speakerSide: 'A', speakerPosition: 1, startText: '最后有请正方选手{发言人}进行总结陈词，时间为3分钟。', endText: '时间到，请正方停止发言。感谢正方选手的总结陈词。本场正式辩论环节全部结束。' },
    { label: '数据检验', duration: 240, optional: true, startText: '请问双方辩手及评委是否申请数据检验？如申请，时间为4分钟，仅检验证据真实性，不展开新论证。请提供论据来源、说明材料及相关解释。', endText: '数据检验时间到，请停止讨论。评委将根据双方材料判断证据可信度及论据效力。' },
  ]);
  dao.saveRecord(timer);
});
