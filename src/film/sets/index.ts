import type { TemplateId } from '../../core/schema.ts';
import { blankPage } from './blank-page.ts';
import { cartoon } from './cartoon.ts';
import { chat } from './chat.ts';
import { classifieds } from './classifieds.ts';
import { corridor } from './corridor.ts';
import { engraving } from './engraving.ts';
import { foggedWindow } from './fogged-window.ts';
import { headHouse } from './head-house.ts';
import { inkblot } from './inkblot.ts';
import { intertitle } from './intertitle.ts';
import { letter } from './letter.ts';
import { lighthouse } from './lighthouse.ts';
import { match } from './match.ts';
import { museumLabel } from './museum-label.ts';
import { nightTrain } from './night-train.ts';
import { photograph } from './photograph.ts';
import { receipt } from './receipt.ts';
import { rooftopSign } from './rooftop-sign.ts';
import { slides } from './slides.ts';
import { sunlitRoom } from './sunlit-room.ts';
import { table } from './table.ts';
import { typewriter } from './typewriter.ts';
import type { SetModule } from './types.ts';

/** One module per template. Add a set here and in core/templates.ts and it is available everywhere. */
export const SETS: Record<TemplateId, SetModule> = {
  'sunlit-room': sunlitRoom,
  match,
  typewriter,
  'fogged-window': foggedWindow,
  lighthouse,
  'rooftop-sign': rooftopSign,
  corridor,
  inkblot,
  'museum-label': museumLabel,
  intertitle,
  classifieds,
  'night-train': nightTrain,
  photograph,
  slides,
  chat,
  cartoon,
  'head-house': headHouse,
  receipt,
  letter,
  'blank-page': blankPage,
  engraving,
  table,
};
