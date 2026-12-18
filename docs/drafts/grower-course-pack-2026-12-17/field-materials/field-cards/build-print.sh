#!/bin/sh
# Builds FIELD-CARDS-PRINT.html (one card per A4 page) from the four card sources.
# Run from docs/drafts/grower-course-pack-2026-12-17. Needs pandoc.
set -e
{
  printf '::: {.cover}\n# Field cards: four grower lessons\n\n**Draft for review, not published.** One card per page. Print on A4, single-sided. The practice garden and all numbers are fictional; they are not planting, water or price advice for any region. Check sowing months with your seed packet and local extension office.\n\nCards: 1 Read the site, then trace the boundary · 2 From beds and a sowing window to a seasonal plan · 3 Record the real harvest, then hand it over for packing · 4 Show what changed, in a report someone else can check.\n:::\n\n'
  for f in field-materials/field-cards/CARD-*.md; do printf '::: {.card}\n'; cat "$f"; printf '\n:::\n\n'; done
} | pandoc -f markdown -t html5 -s --metadata pagetitle="Field cards (draft)" --metadata lang=en -H field-materials/field-cards/print-style.html -o FIELD-CARDS-PRINT.html
