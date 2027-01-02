# AI maps that passed the check and were wrong

2 January 2027. Nine AI sheets of one saved design all read "Visible redraw checked" and held
visible errors. That check compares pixels with the input. It proves the model drew something,
and nothing about what it drew.

The sheet lists below were rebuilt from the saved design with `planGuide`, so the causes are
read from what the model was actually told.

| Fault | Cause | Change |
|---|---|---|
| A metal-roofed building on grey ground (Site, Structures, Water, Phasing) | The grey patch is the recorded "Yard & parking" area. Only the Site sheet keyed it. Other sheets had no mark or word there, and the brief asks for the photo's real roof colours. | Every sheet outlines recorded paving and cleared ground and says it has no roof or walls. The brief says pale patches there are ground. |
| The same building, second cause | A 2022 drone photo shows a grey shade net over the vegetable garden there (matched by eye; the design records no such structure, and the satellite sits about 4 m off). The brief said to keep the photo's "structures". | Only what the list and guide marks record may be drawn. A photo gives ground colour and terrain. The "structures in place" wording is gone. |
| Water: the beds under the drip rows | The exact sheet shows them quietly. The guide left them out. | They are outlined and listed. |
| Phasing: built swales labelled "proposed" | The sheet listed phases only. No status or count reached the model, and the shared brief told it to distinguish existing from proposed. It made up a legend. | The sheet lists what is already built, with counts. The brief allows no feature legend or status labels there. |
| Phasing: 5 tanks for 4 | The pond is drawn as a circle in the same water ink as the tank circles, unnamed. | It is listed by name as open water, not a tank. |
| Sector and Zones: "(1)" after legend lines | The brief said to print "the count" before the bar. These lines have none, so the model made one up. | A count is printed only where a line ends in ×N. |
| Planting: "TT", missing labels | The list is right. The model misdrew TR and dropped some of 38 hand-lettered codes, several on beds about 25 px apart. | None that can promise correct lettering. |
| Earthworks: 15 of 16 tree pits, 8 of 10 beds | The list is right (16 pits, 10 beds). The model drew fewer. | None that can promise correct counts. |

## What the photo rule drops

Real things the design does not record, such as a neighbour's building, a mature tree or a shade
net, are now asked for as plain ground. To have one drawn, record it in the design. Neighbouring
buildings outside the boundary are left as quiet ground by choice.

## A check for counts and status

Nothing reads the finished picture, so no automatic check can catch a wrong count today. Each new
AI page now carries `planFacts`: names, counts and status taken from the sheet's own list. The
review page shows them beside the picture, and `get_finished_map` returns them, so a person or an
assistant counts against the plan. Nothing is drawn onto the model's image.

## Not verified

No image was rendered. Whether the model now leaves the yard unroofed, draws nothing unlisted and
stops making up counts is unknown until a paid render, which needs the owner's approval. The guide
sent to the model still holds the photo, so the rule is an instruction and not a guarantee. The
lists and instructions build for all nine sheets on satellite, drone photo and plain paper. Pages
made before this change have no list.

A separate plain-paper Water render (old instructions) drew 7 of 9 drip lines and added tufts and
bushes. The worker's picture check recorded it as "content-erased" for being 30% blank, which may
not suit plain paper. That check is unchanged.

## Owner decisions

- Draw the key and labels in the app over or beside the model's picture. This would end the label
  and legend faults, and reverses the 30 December 2026 whole-page policy
  (`docs/MCP-AI-MAP-RENDERING.md`).
- Have a vision model read each finished page against `planFacts`. This would flag wrong counts by
  itself, and costs money on every render.

## After the first paid render: words were not enough

One high-quality satellite Site page on the merged wording (map `c433e20e…`, 2 January 2027) still drew
the grey patch beside the crèche as a metal-roofed building, and added trees and a hut the design does
not record. Tanks (4), raised beds (9), pond and tunnel were right.

Cause: the model is sent the sharp satellite picture with thin outlines on it. It copies what it sees.

Change: on satellite pages the guide now has one flat soil colour (the median of the picture) with the
real pixels only inside recorded roofs. Softening at 8 m per sample was tried first on the real guide and
left a grey blob and dark blobs. Drone-photo and plain-paper pages are unchanged. Tracks and wild trees
no longer reach the model unless drawn in the design.

Not verified: no paid render has been made with the new picture.

## After the second paid render: seven beds for nine, and a tunnel beside them

The satellite Site page on plain soil (map `d054aa97…`) drew no invented buildings, huts or trees, and
its tanks, pond, fence and key were right. It drew 7 of the 9 beds, and the shade tunnel as a small
closed tunnel at one end of them. The key said "Raised Bed ×9".

Cause, seen on the guide sent to the model: nine bed outlines and the tunnel's own outline, all thin
white lines of one weight. A bed could not be told from the soil between two beds. The tunnel was
listed by one centre point.

Change: beds are filled solid green. A shade net is marked by rings at its four corner posts instead of
an outline, and its line gives those corners and how many beds the sheet draws beneath it. The brief
says a green shape is one bed and the net covers the whole area between the posts. Checked by drawing
the new marks for a garden of the same shape: nine separate beds and four posts.

Not verified: no paid render has been made with the new guide. An image model can still miscount.
