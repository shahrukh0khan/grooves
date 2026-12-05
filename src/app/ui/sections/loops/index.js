import main from './main';
import band from './band';
import slotSettings from './slot-settings';

/** Loops group track editor: slot strip + Overdub band panel + selected-slot settings panel. */
export default (state) => [main(state, band(state)), slotSettings(state)];
