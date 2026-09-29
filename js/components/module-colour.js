import { COLOUR_PALETTE } from '../core/schema.js';
import { getModule, updateModule } from '../models/modules.js';
import { openColourMenu } from '../ui/colour-menu.js';
import { undoToast } from '../ui/toast.js';

function colourName(value) {
  return COLOUR_PALETTE.find((colour) => colour.value === value)?.name.toLowerCase() || 'a custom colour';
}

/** Opens the quick colour menu for a module, with undo after a change. */
export function openModuleColourMenu(anchor, moduleId, { extraItems = [] } = {}) {
  const module = getModule(moduleId);
  if (!module) return;
  openColourMenu(anchor, {
    value: module.colour,
    title: `${module.name} colour`,
    extraItems,
    onSelect: (colour) => {
      if (colour === module.colour) return;
      updateModule(module.id, { colour });
      undoToast(`${module.name} is now ${colourName(colour)}`, () => updateModule(module.id, { colour: module.colour }));
    },
  });
}
