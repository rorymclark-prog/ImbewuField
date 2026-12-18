# Glossary for a future isiZulu translation

**Status: draft for review. Not a translation.** This glossary prepares the four lessons in this pack for a translator and a native-speaker reviewer. It explains the sense each English word carries in these lessons, and warns about other senses that could pull a translation the wrong way.

The column "Wording already in the app" quotes isiZulu strings that are already in ImbewuField (`lib/locales/zu.ts` and other isiZulu drafts on `main`, 17 December 2026). I copied them so the translator can stay consistent with what growers see on screen. **I have not checked them as a speaker. Quoting them does not mean they are right.** Where the app uses two different words for one idea, both are listed for the reviewer to decide.

## How to use this glossary

- Translate the **sense**, not the English word. Several words below mean one thing in these lessons and something else in everyday speech.
- Keep **screen names** (for example **Save harvest**) matched to whatever the app shows in isiZulu at the time of translation. If the app still shows English for a control, keep the English name and add the isiZulu sense in brackets, so a grower can find the button.
- Keep the three kinds of value apart: an **assumption** (what someone expects or chose), a **forecast or figure on paper** (what the planner works out from assumptions), and an **actual record** (what was measured or happened). These lessons depend on that difference. If one isiZulu word ends up covering two of them, the lessons stop working.

## A. Land and the map

| English term | Sense in these lessons | Other senses to avoid | Wording already in the app (unreviewed) | Note for translator and reviewer |
| --- | --- | --- | --- | --- |
| site | The whole place where the garden is: the land a grower or group works. | A website; a construction site. | "indawo" is used for place and site (for example "Yabelana ngale ndawo", *Share this site*). | "Indawo" is very general (place, space, area). Check that the lesson still separates *site*, *place pin* and *growing area*, which the course teaches as three different things. |
| place (saved place, pin) | One saved point on the map, with a name, used to find the site again. It does not outline any land. | Position in a queue; a seat. | **Save place** → "Londoloza indawo"; **Places** → "Izindawo". | The lesson's key point is that a pin is a point, not an area. The translation must not suggest the pin "covers" the land. |
| land boundary | A line drawn around the land on the map, corner by corner. In these lessons it is a **planning outline**, not a surveyed or legal boundary. | A legal title boundary; a social limit ("set boundaries"). | **Land boundary** → "Umngcele womhlaba"; **Boundary** → "Umngcele"; "Umngcele udwetshiwe" (*Boundary traced*). | Make sure the isiZulu does not imply legal ownership or a surveyed line. Lesson 1 says this outright. |
| parcel | One named area drawn on the map, listed under **Parcels**. | A posted package. | **Parcels** → "Iziqephu". | "Isiqephu" can also mean a section, episode or chapter. Check that growers read it as a piece of land on the map. |
| trace | To draw a line on the map by tapping each corner in order. | To trace a person or phone; to copy by tracing paper. | "Dweba" (*draw*) is used for drawing a boundary. | "Draw" is fine for the action. Keep the idea of following real corners on the ground, not inventing a shape. |
| corner | A point where the boundary line turns. The app calls these corners (**Add corner**). | A street corner; a difficult situation ("in a corner"). | — | — |
| growing area | Ground actually used for crops: beds and plots, without paths, house or unplanted land. | — | — | Must stay different from *site* and *boundary*. Lesson 1's common mistake depends on it. |
| bed | A narrow strip of prepared soil for growing vegetables, about 1–1.2 m wide in the course. | A bed for sleeping; a river bed. | Two words already appear: "umbhede" ("Umbhede omusha wemifino", *New veg bed*) and "isicansi" ("Thatha isithombe socansi…", *Photograph a bed…*). | **Reviewer decision needed:** choose one word for a garden bed and use it everywhere. "Umbhede" also means a sleeping bed. "Isicansi" is also a sleeping mat. |
| plot (staple plot) | A larger growing area for staples such as maize or beans. | The story of a book; a graph ("plot a chart"); a secret plan. | "Isiza" ("Isiza sezitshalo eziyisisekelo", *Staple crop plot*). | Keep it distinct from *bed* and from *parcel*. |
| area (m²) | The size of a drawn shape in square metres, worked out from the corners. | A region ("this area of KZN"); a topic. | — | Lesson 1 teaches that a drawn area is only as good as its corners. If the word for area also means "place", add "ubukhulu" (size) or an equivalent so the meaning is clear. |
| satellite picture | The photograph from above that the map shows. It can be months or years old. | — | — | Do not translate it as a live view. |

## B. Planning and timing

| English term | Sense in these lessons | Other senses to avoid | Wording already in the app (unreviewed) | Note for translator and reviewer |
| --- | --- | --- | --- | --- |
| plan (crop plan, production plan, seasonal plan) | What the grower intends to grow, where and when. It is **not** a record of what happened. | A drawing or design; a scheme. | "Uhlelo" ("Uhlelo lokukhiqiza lwenziwe", *Production plan done*; "uhlelo lwezitshalo" for crop plan in the sample list). | "Uhlelo" also means a programme or a schedule. That fits here. Keep "plan" away from words that mean "done" or "recorded". |
| sowing window | The months when a crop can usually be sown in a given climate. The planner shows it as **Sow month** choices. | A window in a house; a computer window. | — | Translate as a span of time ("isikhathi sokuhlwanyela" or similar, for the reviewer to choose). Do not use the word for a house window. |
| sow / plant out / transplant | *Sow*: put seed in soil or trays. *Plant out / transplant*: move seedlings from a tray or nursery into the bed. | "Plant" as a factory; "sow" as a female pig in some English. | — | These are two separate steps with separate dates. The lessons rely on keeping them apart. |
| seedling, tray, nursery | Young plants raised in trays before planting out. A nursery here is a seedling area, not a children's nursery. | Crèche or child-care nursery. | — | **Important:** the app's other sample garden is at a crèche. Make sure "nursery" (seedlings) is not read as child care. |
| month (planner months) | The planner works in whole months. A calendar file uses the first day of the month as a placeholder. | — | — | Lesson 2 warns that the 1st of the month is not the real task date. |
| calendar names | The four sowing-calendar choices on screen: **Winter frost**, **Light frost at most**, **Hot area, no frost**, **Winter rainfall**. | — | Not checked in the isiZulu UI. | Use whatever names the isiZulu app shows. If it still shows English, keep the English and explain it in brackets. |
| frost | Ice forming on plants and ground on cold nights. It can kill tender crops. | — | "Isithwathwa" ("Isithwathwa & isikhathi sokukhula", *Frost & growing season*). | — |
| season | (1) A climate season (summer, winter). (2) In **My Records** exports, a fixed reporting block of three months (September–November and so on). | Sports season; spice ("season the food"). | "Isikhathi" (time, period) and "isizini" (loanword) both appear. | The lessons use both senses. Make the reporting sense clear wherever it appears, because it is not a growing season. |
| target (buyer target, weekly target) | An amount a buyer wants each week, which the grower plans towards. | Something you shoot at; a person being aimed at. | — | Use a word meaning a planned amount or goal, not a word for aiming at a person. |
| order | (1) A buyer's request for produce. (2) Sequence ("tap corners in order"). | A command. | — | The lessons use both senses. The translator needs to tell them apart in each sentence. |
| covered on paper | The planner's status when planned plantings could, in theory, meet a target. **No food has been picked yet.** Other statuses: **Not covered yet**; **Covered on paper, may be early**. | Covered as in protected (ground cover, a cover crop). | Not checked in the isiZulu UI. | Keep "on paper" explicit. It is the whole point of the status. *18 December:* the practice garden never shows this status (O-12); the lessons now also say "enough on paper" in plain words. Use the same "on paper" idea for both. |
| share of the bed | The part of one bed that a planting uses. *18 December:* on the phone the choice is **Whole bed**, or *Split this bed (intercrop or stagger a succession)?* (O-09). | Sharing with people; a company share; "Share" to send a file. | "Yabelana" is used for sharing with people. Do **not** reuse it for a share of a bed. | Three senses of "share" appear in the course: a bed share, sharing a file, and Fair Share (an ethic). Each needs its own word. |

## C. Values: assumption, forecast and record

| English term | Sense in these lessons | Other senses to avoid | Wording already in the app (unreviewed) | Note for translator and reviewer |
| --- | --- | --- | --- | --- |
| assumption | A value someone chose or expected (for example plants per square metre) before it is checked. | Arrogance ("assuming"). | — | Must be visibly different from *record*. |
| estimate | A best guess of an amount. In the planner, a grower's estimate is an assumption with its source written down. | — | "Isilinganiso" ("Isilinganiso esingakaqinisekiswa", *Rough estimate — not confirmed*). | "Isilinganiso" can also mean a measure, a ratio or an average. A grower might read it as measured. Consider adding "sokuqagela" (guessed) or an equivalent, for the reviewer to choose. |
| forecast / figure on paper / benchmark | A number the planner works out from assumptions, such as kilograms per cycle. It is not food picked or money received. | Weather forecast (related, but not the same). | — | Lessons 2 and 4 rely on this. Avoid words that suggest a promise or a certainty. |
| actual record | Something that happened and was written down or saved: a weighed harvest, a sale, a handover. | A music record; a sports record ("a new record"). | "Amarekhodi Ami" (**My Records**); "irekhodi" as a loanword. | The loanword "irekhodi" is fine as a screen name. In the lesson text, make "what actually happened" clear. |
| evidence / source record | What proves a record: a weigh slip, a photo of the scale, a buyer's signature, a notebook line. | Evidence in a court case. | "Ubufakazi" ("Ubufakazi & amaxweba", *Evidence & documents*). | "Ubufakazi" also means testimony. That is acceptable, but keep the field sense: paper or photo proof made at the time. |
| unknown | A value nobody has measured yet. It must stay unknown, not become zero. | — | Not checked in the isiZulu UI. | The translation must not read as "none" or "zero". |
| zero | The number 0: a real measured nothing. | — | — | Contrast it with *unknown*. Lesson 3's common mistake depends on this. |
| marketable share | The part of the harvest good enough to sell. | Shares in a company. | — | The example garden uses a practice figure. The lesson does not give a real loss rate. |

## D. Harvest, packing and handover

| English term | Sense in these lessons | Other senses to avoid | Wording already in the app (unreviewed) | Note for translator and reviewer |
| --- | --- | --- | --- | --- |
| harvest | (1) Noun: the produce picked. (2) Verb: to pick it. (3) The harvest season. | — | "Isivuno" (**Save harvest** → "Londoloza isivuno"; **Recent harvests** → "Izivuno zakamuva"). | Mostly sense (1) in these lessons. |
| picked | The **Picked** tab in **My Records**, meaning produce harvested. | Chosen or selected ("picked a crop from the list"). | The tab label **Picked** has no isiZulu string yet. **Kg harvested** → "Kg eqoqiwe" (from *-qoqa*, to gather or collect). | **Reviewer decision needed:** the app uses *-vuna* (harvest) for **Save harvest** and *-qoqa* (gather) for **Kg harvested**. Choose one family of words for the same action, and do not use the word for "chose". |
| weigh / kilogram (kg) | Measure mass on a scale, in kilograms. | — | — | Keep "kg" as written. |
| bunch | A tied handful of leaves or roots, counted, not weighed. **A bunch is not a fixed weight.** | A group of people ("a bunch of friends"). | — | Use the everyday market word. |
| crate | A container that harvested produce is carried and packed in. | — | — | — |
| pack / packing / packing sheet | Getting produce ready for a buyer: sorting, trimming, weighing, bagging, boxing. A **packing sheet** lists what goes to which buyer. | **Download pack** (lesson files for offline use); a pack of animals. | — | **Collision:** the app also says "pack" for lesson downloads. Use different words for produce packing and file downloads. |
| handover | The moment produce leaves the grower and is received by a packer, buyer, driver or kitchen. A handover record says what, how much, when, to whom and in what condition. | Handing over a job or an office; the course's "phase handover" document, which is a different thing. | — | Must carry "from someone to someone". The receiver's check is part of the meaning. |
| delivery | A handover to a buyer. | Childbirth. | — | Avoid the childbirth sense. |
| buyer / outlet | The person or business receiving produce (veg-box scheme, market stall, community kitchen). | — | **Buyer** → "Umthengi". | In a community garden a kitchen may receive produce without paying. Keep "receiver" general enough for that. |
| sale / sold | Produce exchanged for money or credit. A sale is not the same as a handover, and not proof of payment. | — | The **Sold** tab has no isiZulu string yet. | — |
| shade / field heat | Shade keeps picked produce out of direct sun. *Field heat* is the warmth produce carries from the field. | — | — | Use a plain phrase ("ukushisa okuvela ensimini" or similar, for the reviewer). |
| drinking-quality water | Water that is safe to drink, used for washing hands and any produce washed before eating. | — | — | **Safety term.** Have it checked by a reviewer who knows local health wording. |

## E. Saving, offline and sharing

| English term | Sense in these lessons | Other senses to avoid | Wording already in the app (unreviewed) | Note for translator and reviewer |
| --- | --- | --- | --- | --- |
| save | Store on the phone or account so it is still there later. | Rescue; save money. | "Londoloza" (to keep or preserve), for example "Kulondoloziwe" (*Saved*). | Good fit. Keep it consistent. |
| offline / online | Without or with a working internet connection. | — | "Awukho ku-inthanethi — usebenzisa amakhophi agcinwe kule divayisi" (*Offline — using this device's saved copies*); "ungaxhunyiwe ku-inthanethi". | Consistent with app usage. |
| saved on this device | Stored only on this phone or browser, not yet anywhere else. | — | — | Lessons 1–4 depend on "this device" being clear. A phone that breaks takes these records with it. |
| sync / waiting to send / queued | A record saved on the phone that will be sent when the connection returns. | — | — | Translate the idea "waiting to send", not "done". |
| Prepare fieldwork on this device | The button on the offline page that stores field pages for use without signal. | — | "Lungiselela umsebenzi wasensimini kule divayisi". | Already in the app. Keep it word for word. |
| download / export | Make a file on the phone (PDF, CSV). **Downloading does not send it to anyone.** | — | "Landa ikhophi" (*Download a copy*); **Export PDF** → "Khipha i-PDF". | — |
| share (a file) | Send a file to a chosen person. | Bed share; Fair Share. | "Yabelana". | See *share of the bed* in Part B. |
| report | A document that sets out what happened, for a grower or mentor to check. | To report someone; a news report. | "Umbiko" ("Londoloza umbiko", *Save report*). | — |
| snapshot / version | A saved report keeps the words it had when saved. New evidence does not change it until a new report is made. | — | — | — |
| verify / check | Compare a record with its evidence and say whether they agree. | — | — | Prefer a word meaning "compare and confirm" over "approve". A mentor checks; they do not sign off a harvest they did not see. |

## F. People and roles

| English term | Sense in these lessons | Other senses to avoid | Wording already in the app (unreviewed) | Note for translator and reviewer |
| --- | --- | --- | --- | --- |
| grower | The person or group growing the crops. | — | "Umlimi" (*Farmer*) in the role list. | ImbewuField's roles are farmer, mentor, student, ngo and funder. "Grower" in these lessons means the farmer role. |
| mentor | A person who supports and checks a grower's work. | — | "Imeluleki". | — |
| facilitator | The person running the lesson with a group. | — | — | — |
| practice / example / sample | Invented records for learning. **Not real farm data.** | A soil or water sample. | "Isibonelo" (example) and "isampula" (loanword) both appear, for example "imodi yesampula". | **Reviewer decision needed:** "isampula" can be confused with a soil sample. Lessons 1 and 4 mention both senses. |
| tour | The guided sample walkthrough in the app (**Tour**). | A holiday trip. | **Tour** → "Uhambo"; "uhambo lokufundisa" (*teaching tour*). | — |

## G. Terms added on 18 December 2026 (field materials and phone walk)

| English term | Sense in these lessons | Other senses to avoid | Wording already in the app (unreviewed) | Note for translator and reviewer |
| --- | --- | --- | --- | --- |
| entry date / picking date | *Entry date*: the day a record is typed into the phone. *Picking date*: the day the produce was picked. They can differ. | — | Not checked in the isiZulu UI. | The two must have different words. Lesson 3 and both variations depend on the difference. |
| duplicate | The same harvest saved twice by mistake. | A copy made on purpose (a photocopy). | — | Make clear it is a mistake to flag, not a backup copy. |
| availability (bed availability) | Whether a bed is free to plant in a given period, which the grower must confirm (**I confirm availability for A1 …**). | Being free to meet someone; stock being in a shop. | Not checked in the isiZulu UI. | The planner finds 0 kg until the bed is confirmed. The word must mean "the bed is free", not "the crop is available". |
| capacity (estimated capacity) | How much a planting could give on paper, worked out from estimates. | The size of a container; a person's ability. | — | It is a forecast. Keep it apart from *picked*. |
| enough on paper | The plan's estimate is at least what is needed. Nothing is picked yet. | — | — | Same idea as *covered on paper*. |
| short harvest / shortfall | Less was picked or packed than the order needed. | — | — | Neutral, not blaming. |
| sorted out (damaged, too small) | Produce removed while packing because it can't be sold. | Sorted as in solved ("it's sorted"). | — | Different from produce **kept** for the family and from produce **given**. |
| gift / given (not sold) | Produce handed to households or a soup kitchen without payment. It is not recorded as a sale. | — | — | Must not use the word for *sale*. Variation A depends on it. |
| rota | A turn-taking plan for who picks on which day. | — | — | A community-garden word; check what growers actually say. |
| record keeper | The one person who types the paper sheet into the phone. | A file clerk; an archivist. | — | A role in a group, not a job title. |
| workspace (practice workspace) | The practice garden's own page with its buttons (**Open market garden workspace**). | An office. | — | Learners must recognise the button. Keep the screen name if the app shows English. |
| reset | Practice records go back to the start, for example after reloading the page. | Resetting a phone to factory settings. | — | Make clear only the practice records reset, not the phone. |
| missed step | A step a learner skipped, which changes what the screen shows (for example 0 kg). | — | — | Neutral; not "failure". |
| recovery exercise | A short task for a learner who missed a step. | Recovery from illness. | — | Prefer a plain "try again" sense. |

## H. Context and examples for the native-language reviewer

Each line gives a sentence as it appears in the lessons or field materials, where it appears, and what the translation must keep. Check each in context, not only in the table above.

| Term | Example sentence (English, as written) | Where | What must survive in translation |
| --- | --- | --- | --- |
| land boundary, traced | "The map area is **traced, not surveyed**." | Field card 1, quick check | A drawn outline is not a legal or surveyed boundary. |
| corner, Undo, Cancel | "Wrong corner: **Undo**. With fewer than 3 corners, **Cancel** throws the whole drawing away." | Field card 1, step 10 | **Undo** removes one corner; **Cancel** removes all. The two words must not sound alike. |
| area, hectare | "30 m × 30 m should be close to 0.09 ha." | Lesson 1, step 13 | Area as size, not place. Keep the number and unit unchanged. |
| assumption | "That 80% is an **assumption**. Write it on your assumption list." | Lesson 2, §4e | Something chosen or expected, not measured. |
| forecast | "*Estimated gross capacity: 11.52 kg* … is not a promise to the buyer." | Lesson 2, §5 | A worked-out guess. Must not sound like a promise or a result. |
| availability | "The planner will not assume a bed is free." | Lesson 2, step 18 | The bed being free, confirmed by the grower. |
| unknown | "*Planned quantity unknown*." | Lesson 2, step 22 | Not measured yet. Not zero. |
| picked / entry date | "The entry counts in the month you **save** it." | Lesson 3, §4a box | The day of typing is not the day of picking. |
| handover | "Follow the lettuce: **6 picked → 4 sold → 3 handed over.**" | Lesson 3, §2 | Three different events, three different words. |
| sold vs given | "Only the **stall sale** goes in **Sold**." | Variation A, worked task 4 | A gift is not a sale. |
| duplicate | "Mark the duplicate on the sheet … and use **21** in every report." | Variation A, worked task 3 | A mistake to flag; the paper total wins. |
| short of the order | "Short of the order: 4 kg (15 − 11)." | Variation B, task 3 | Neutral; worked out from records. |
| tell the buyer early | "Telling the shop a day early let the shop buy elsewhere." | Variation B, worked task 4 | Respectful, practical tone. |
| not known yet | "Gaps you can't explain are written as 'not known yet', not filled with a guess." | Capstone, before you hand in | Honest uncertainty, not failure. |
| on track / target met | "Does any sentence say 'target met' or 'on track' from one day's pick? Change it." | Field card 4, quick check | The translation of "target met" must sound as strong as the English, so learners see why it is wrong. |
| drinking-quality water | "Only water safe to drink touches produce. Never river, dam or used household water." | Field card 3, step 3 | A food-safety rule; must stay a firm instruction, not advice. |
| sick picker | "Anyone with diarrhoea or vomiting does not pick or pack today." | Field card 3, step 1 | Firm, plain, and not shaming. Check the polite but clear word for each symptom. |

## Terms deliberately left in English

- **Screen and button names** (**Save harvest**, **Picked**, **Land boundary**, **Prepare fieldwork on this device**) where the isiZulu app still shows English. Translators should check the live app before deciding.
- **Units**: kg, m², R.
- **Crop names**: the course uses South African everyday names: lettuce, Swiss chard (often sold as "spinach"), carrots. **Native-speaker review needed** for the local names growers actually use at market.
