# AI maps that passed the check and were wrong

2 January 2027. Nine AI sheets of one saved design all read "Visible redraw checked" and held
visible errors. That check compares pixels with the input. It proves the model drew something,
and nothing about what it drew.

The sheet lists below were rebuilt from the saved design with `planGuide`, so the causes are
read from what the model was actually told.

| Fault | Cause | Change |
|---|---|---|
| A metal-roofed building on grey ground (Site, Structures, Water, Phasing) | The grey patch is the recorded "Yard & parking" area. Only the Site sheet keyed it. Other sheets had no mark or word there, and the brief asks for the photo's real roof colours. | Every sheet outlines recorded paving and cleared ground and says it has no roof or walls. The brief says pale patches there are ground. |
| Phasing: built swales labelled "proposed" | The sheet listed phases only. No status or count reached the model, and the shared brief told it to distinguish existing from proposed. It made up a legend. | The sheet lists what is already built, with counts. The brief allows no feature legend or status labels there. |
| Phasing: 5 tanks for 4 | The pond is drawn as a circle in the same water ink as the tank circles, unnamed. | It is listed by name as open water, not a tank. |
| Sector and Zones: "(1)" after legend lines | The brief said to print "the count" before the bar. These lines have none, so the model made one up. | A count is printed only where a line ends in ×N. |
| Planting: "TT", missing labels | The list is right. The model misdrew TR and dropped some of 38 hand-lettered codes, several on beds about 25 px apart. | None that can promise correct lettering. |
| Earthworks: 15 of 16 tree pits, 8 of 10 beds | The list is right (16 pits, 10 beds). The model drew fewer. | None that can promise correct counts. |

## A check for counts and status

Nothing reads the finished picture, so no automatic check can catch a wrong count today. Each new
AI page now carries `planFacts`: names, counts and status taken from the sheet's own list. The
review page shows them beside the picture, and `get_finished_map` returns them, so a person or an
assistant counts against the plan. Nothing is drawn onto the model's image.

## Not verified

No image was rendered. Whether the model now leaves the yard unroofed and stops making up counts
is unknown until a paid render, which needs the owner's approval. Pages made before this change
have no list.

## Owner decisions

- Draw the key and labels in the app over or beside the model's picture. This would end the label
  and legend faults, and reverses the 30 December 2026 whole-page policy
  (`docs/MCP-AI-MAP-RENDERING.md`).
- Have a vision model read each finished page against `planFacts`. This would flag wrong counts by
  itself, and costs money on every render.
