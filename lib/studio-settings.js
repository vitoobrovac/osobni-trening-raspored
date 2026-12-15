const standardHours = () => [[['07:00','22:00']], [['14:00','22:00']], [['07:00','22:00']], [['14:00','22:00']], [['07:00','22:00']], [], []];
const lastStarts = () => ['20:30', '', '20:30', '', '20:30', '', ''];
export const newStudioSettings = () => ({ hours:standardHours(), advanceDays:42, lastStarts:lastStarts(), dates:{}, scheduleVersion:1 });
