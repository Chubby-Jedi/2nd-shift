# Changelog

## Unreleased

### Shifts, levels, storage and speed
- Every plant gives exactly 10, in one go or several. Leave a harvest halfway and the cut buds are yours; the plant remembers the rest.
- Porch Light is now Kush. Crisp and Plain are gone: all bags of a strain are one stack. Old saves are converted with every count kept. Prices are per unit now, so a plant is worth about what it was.
- Packing: an open pouch, buds drop in, the mouth closes and the zip runs across. Drop them anywhere on the mat. Folding table 2 at a time, Foot Sealer 5, Bag-O-Matic 10, shelf +2.
- A shift runs from 8 AM to 3 AM. Night Watch starts at 9 PM: two officers walk the block, bags sell for 20% more, deliveries earn 25% more XP. They replace the old 8 PM to 5 AM night rate.
- At 3 AM the clock stops until you go home and sleep. Plants and deadlines wait too.
- XP and levels. Deliveries earn XP, sleep pays it out, an End of Shift summary shows it. The level is on the character page.
- A storage cabinet: 20 slots, in the building view like any furniture.
- Orders you've accepted come before chores. Pin any objective in the Journal to keep it on screen. "Show on map" picks the building and points you there.
- The mouse turns your head the moment a screen closes. Browsers refuse to capture it for a second or so after Esc, and the pointer used to sit there until they did.
- The street keeps moving at full speed behind conversations and receipts. It used to be redrawn 22 times a second behind a receipt, which looked like Dez was slowing the game down.
- Automatic graphics times a few pictures before you start, no longer forgets how slow it was every time you open the phone, and gives up pixels before it gives up shadows and textures.
- Medium is smoothed (it wasn't at all), and Medium, High and Ultra get a second pass over the finished picture for bright edges. Signs and fences are sharper at an angle.
- Coverage in the building view stops at the walls.
- The compass no longer breaks when the next job isn't anywhere in particular.

### Controls, packing and speed
- Space jumps, once per landing. The mouse comes back by itself after panels, the building view and hands-on jobs. Keys still held when a panel closes keep working, and none stick.
- Furniture and plants at home are no longer drawn through the wall while you're outside. With four lights and twelve plants that was up to 78 extra draws every time you turned away from Dez.
- Moving furniture no longer leaks shapes: 20 moves used to leave 720 behind. The bag and cash you hand over are made once and reused.
- On Medium and up, the lighting refresh every few seconds is spread over many frames instead of stopping one of them.
- Watering: the ring travels round the pot again and you have to follow it. The old "no timing" switch for packing was also freezing it; easier aiming is its own setting now, off to start with.
- Packing is drag and drop. The symbols and the clock are gone.
- Harvesting: a click that starts and ends between two frames counts, and goes to the bud that was lit when you clicked. Hands, can and scissors no longer cut into the grow light.
- Water barrels reach 2.2 m, up from 1.5, and show what they cover. FRONT arrows on furniture. The space meter's bar and words show the same number. Buttons in the building view no longer light up or pick what's behind them.
- The first shift is tracked in one place, so the HUD and the Journal always name the same step whether you use your hands or the building view, and a finished step stays finished.
- Outside, markers for things at home lead to your front door. Rearranging from the phone is switched off out there and says why.
- The dark splinters on the basketball court on the two lightest presets are gone. Dez's hand meets the ball. Neighbours shift their weight, look down now and then, and nod when you walk up.

### Polish
- Bare minimum draws 16 to 42% fewer triangles and works out light, colour and fog at corners instead of at every pixel. Measured without a graphics card, a frame takes 24 to 49% less time: 20 FPS outdoors became 30, 30 indoors became 60.
- Changing graphics settings keeps the last picture up until the new one is ready, instead of going solid blue.
- The preset that turned out to run well is remembered, so a reload doesn't start slow all over again. Graphics has a button to try the higher one again.
- Walking, timers and hands-on jobs run at the same speed at 5 FPS as at 60.
- The packing beat game is gone, with streaks and a results sheet in its place for a while. The drag and drop above has since replaced that too.
- Hotbar labels can't go stale after a swap or a new game. Splitting with ten full slots says "Inventory full" and changes nothing.
- Shop: tabs, bigger pictures, and rows that don't move when you buy. The balance is right the moment you pay, and a double click buys once.
- The phone keeps its place, scroll and focus while it updates.
- Building view: the whole room always fits, at any angle and window size. Lines stay visible at every zoom, and squares in the way get a cross as well as red. Sizes are in squares everywhere.
- Compass, and waypoints for Home, the shop, Dez, Vern and every building. Pick them on the phone's map.
- Neighbours blink, raise their brows, move their mouths and use their hands when they talk. They wave beside their head now, not through it.
- Hanging signs for every building and the shop, and a pavement board outside it. Brighter nights and no more dark patches on walls on the lighter presets.
- Street trees no longer hang leaves at eye level.
- About 6000 overlapping surfaces in the city were moved apart, so edges no longer flicker.

### Speed without a graphics card, and sound
- A preset remembered from an earlier visit no longer overrides "there is no graphics card", which left people crawling at a few FPS. Turning the card on later starts over instead of staying on Low.
- When it can't be played, the game drops straight to what works in about 5 seconds. Big windows get fewer pixels on Bare minimum. Text and menus stay sharp.
- Browsers that hide the graphics card's name are asked outright whether drawing will be slow.
- The title and pause menus say where to turn the graphics card on.
- All sounds redone: knocks, mallets, water and cloth instead of beeps. The constant grow light drone is gone. Nothing plays while the tab is in the background.

### Core gameplay, inventory and polish
- Hotbar: ten slots on 1 to 0, with the wheel and the mouse. What you pick is in your hands. Drag to rearrange, drop on the same thing to combine, right-click to split. Anything without a slot is listed under Tab, Character. Old saves are sorted into slots by themselves.
- Phone moved from P to Tab: Messages, Journal, Products, Contacts, Map, Deliveries. Dealers says Coming Soon. The Character page has a locked backpack slot that holds nothing.
- Watering, filling and harvesting are done by hand up close, with real hands on real tools. Stop with Q or Esc and nothing is lost.
- Packing is a round of stamping tokens to a beat, with ratings and combos. Untimed option in the pause menu and at the bench.
- Corner brackets show exactly what E or F would act on. Everything has a hitbox its own size now.
- The grow light is a soft glow instead of a pink rectangle, overhead wires don't break up, and the clocks tell the time.
- Building view: light hoods turn into outlines, free tray slots are ringed, squares you can't use are striped.
- Far less is drawn: nothing outside while you're indoors except through windows, a light version of the city for distance, and simpler lighting without a graphics card.
- The title says so when the browser isn't using the graphics card.

### Fixed
- A plant could say "Leave it alone" while offering to be watered.
- Journal and next-up steps count things you did early or out of order.
- A pot standing in the dark is pointed out.

### Phone orders and deliveries (stage A of the roadmap)
- Phone on P: messages, a map of the block, and the people who have your number.
- Five customers behind five front doors: Nadine, Boyd, Odette, Kip and Skip, and Unit 5C. Each has their own tastes, order sizes, prices and opinions. Odette and 5C only take Crisp bags.
- Say yes and a timer starts. Turn up early for a tip. Miss it or back out and it costs reputation and a heart.
- Some people ask for one more bag at the door.
- Reputation, in five ranks. Higher ranks bring new customers, more messages, and more orders at once.
- Hearts: regulars order more and tip more.
- Bags you promised are left out when you sell to Dez or Vern, unless you put them back in.
- Mail slots, building names, and an intercom light that shows who is expecting you.
- Old saves keep everything, and start with reputation for the bags already sold, up to Known Quantity.

### Performance, building view and shop
- The title is a still picture, so the game no longer draws the whole city before you press anything.
- Presets picked from the graphics card, a Bare minimum preset, and automatic step-down when it runs badly. Optional FPS and frame times.
- Undo and redo, floor space, better camera controls and clearer labels in the building view.
- Sizes and footprints in the shop, and how much you're short.

### Layout gear
- Water barrel, fan and supply shelf, which only help from the right spot.

### Fixed
- Double-clicking an upgrade could buy the next tier too.
- Closing one panel and quickly opening another could pause the game underneath.
- A lamp reflected dead centre in a puddle could produce an invalid pixel on Ultra.
- The building strip ran off the edge of small windows.
- A utility pole stood in front of the Fernside's door, and a planter in front of the Rosewood's.
