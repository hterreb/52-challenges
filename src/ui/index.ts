/**
 * Shared components. Plain React and CSS, data through props, no store access.
 * Importing from 'src/ui' also loads the tokens, fonts and styles.
 *
 * Cards
 *   Card         { card: CardView; compact?; sub?: string (default: cue text);
 *                  paused?: { backOn?: LocalDate } }   (a filled pip stamps by itself)
 *   CardStrip    { card: CardView; onCheck?(); }       check button is disabled when it cannot be used;
 *                                                      without onCheck there is none
 *   WeekPips     { card; pips }                        one week’s seven days in a line
 *   Stack        { children }   older CardStrips first (oldest on top), the front Card last
 * Marks
 *   SuitIcon     { suit; label? }                      SUIT_NAMES: Record<Suit, string>
 *   CardIcon     { card: Face; label? }                the icon of a card, or the first letter of an own one
 *   GoodWeekTrack{ goodWeeks }
 *   BoonSeal     { held?: boolean (default true) }
 *   BoonRow      { balance; max? (4) }
 *   BoonBalance  { balance; onClick() }                for the Screen `right` slot
 *   WeekChip     { n: number | 'K'; suit }
 *   YearGrid     { cells: YearCell[] }                 includes its key
 * Controls
 *   Button       button props + { variant?: 'solid' | 'outline' | 'quiet'; busy?: text while it works }
 *   Waiting      { children: text }, for a screen that waits
 *   ChoiceGroup  { legend; hideLegend?; children: ChoiceRow[] }
 *   ChoiceRow    input props (name, value, checked, onChange, disabled) + { label; hint?; cost? }
 *   ToggleRow    { label; included; onChange(included) }
 *   CheckRow     checkbox input props + { label; hint? }
 *   ChipGroup    { legend; hideLegend?; options: { value, label }[]; value?; onChange(value) }
 *   ScalePicker  { legend; hideLegend?; max: 5 | 7; value?: number; onChange(n); lowLabel?; highLabel? }
 *   NumberStepper{ label; value; onChange(n); min?; max?; step?; unit? }
 *   Field        input props + { label; hint? }
 *   TextArea     textarea props + { label; hint? }
 * Layout and messages
 *   Screen       { title; right?; children }           renders <main> with the h1
 *   BottomBar    { current: Tab; onSelect(tab) }       Tab = 'today' | 'cards' | 'year' | 'settings'
 *   Sheet        { title; right?; small?; onClose(); children } full-screen dialog, or a small window; open while mounted
 *   Notice       { title; children?; actions?: Button[] }
 *   Badge        { children }                          a chip that is not tappable
 *   Toast        { message?: string; onDone() }        keep it mounted; it calls onDone after 4 s
 *
 * Hook
 *   useHold      (onHold(value))                       handlers for a list whose buttons have data-hold={value}
 *
 * CSS helpers: ui-grow (pushes what follows to the bottom of a Screen), ui-stackv (column of
 * buttons or rows), ui-quiet (secondary text).
 */
import './tokens.css'
import './ui.css'

export { Card, CardStrip, Stack, WeekPips } from './Card'
export { BoonBalance, BoonRow, BoonSeal, CardIcon, GoodWeekTrack, SuitIcon, SUIT_NAMES, WeekChip, weekWords, YearGrid, type Face } from './marks'
export { Button, ChipGroup, ChoiceGroup, ChoiceRow, Field, NumberStepper, ScalePicker, TextArea, ToggleRow, CheckRow, Waiting } from './controls'
export { useHold } from './hold'
export { Badge, BottomBar, Notice, Screen, Sheet, sheetHoldsText, Toast, type Tab } from './layout'
