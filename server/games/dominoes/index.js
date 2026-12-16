import * as rules from './rules.js';

export default {
  id: 'dominoes',
  name: 'Dominoes',
  blurb: 'Dominican style: two teams of two, first to 200.',
  seats: 4,                 // empty seats are filled with computer players
  seatLabel: (i) => `Team ${rules.team(i) + 1}`,
  setup: rules.setup,
  act: rules.act,
  control: rules.control,
  turn: rules.turn,
  bot: rules.bot,
  view: rules.view,
};
