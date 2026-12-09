import JASSUB from 'jassub';

const jassubWindow = window as Window & { JASSUB?: typeof JASSUB };
jassubWindow.JASSUB = JASSUB;
