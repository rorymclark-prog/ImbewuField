"""Build split-edition/ from lessons/ (decision D-5). Run from the pack folder:
    python3 -I split-edition/build-split.py .
Add --mentor-notes to print the facilitator notes for the mentor guide instead."""
import re, sys, os, math
pack = sys.argv[1]
src = os.path.join(pack, "lessons")
out = os.path.join(pack, "split-edition")
os.makedirs(out, exist_ok=True)

LESSONS = {
 "L1": ("L1-read-the-site-trace-the-boundary.md", "reading-landscape-l5"),
 "L2": ("L2-beds-and-sowing-window-to-seasonal-plan.md", "vegetables-staples-l5"),
 "L3": ("L3-record-a-harvest-and-hand-over-for-packing.md", "market-community-l4"),
 "L4": ("L4-show-what-changed-in-a-report.md", "market-community-l5"),
}

def parse(text):
    parts = re.split(r'(?m)^## ', text)
    head = parts[0]
    secs = []
    for p in parts[1:]:
        title, _, body = p.partition("\n")
        secs.append((title.strip(), body.strip("\n")))
    return head, secs

def find(secs, *keys):
    for t, b in secs:
        tl = t.lower()
        if any(k in tl for k in keys):
            return t, b
    raise KeyError(keys)

def strip_num(t):
    return re.sub(r'^\d+\.\s*', '', t)

def clean(b):
    # drop trailing horizontal rule
    return re.sub(r'\n+---\s*$', '', b.strip())

def words(s):
    s = re.sub(r'\[[A-Z]-\d+\]', '', s)          # claim ids are reviewer-only
    s = re.sub(r'[*`#>|_]', ' ', s)
    return len([w for w in s.split() if re.search(r'\w', w)])

report = []
mentor = []
for key, (fn, lid) in LESSONS.items():
    n = key[1]
    text = open(os.path.join(src, fn)).read()
    head, secs = parse(text)
    title_line = head.splitlines()[0]
    lesson_title = title_line.split("·", 1)[1].strip()
    fieldwork = re.search(r'(?m)^\*\*Fieldwork.*$', head).group(0)
    youneed = re.search(r'(?m)^\*\*You need:\*\*.*$', head).group(0)
    story = re.search(r'(?m)^> \*\*The story so far.*$', head)
    story = story.group(0) if story else ""

    s_start = find(secs, "start here")
    s_field = find(secs, "in the field", "before the report")
    s_phone = find(secs, "on the phone")
    s_value = find(secs, "what kind of value")
    s_offline = find(secs, "without signal")
    s_garden = find(secs, "practice garden")
    s_cases = find(secs, "practice cases")
    s_ex = find(secs, "exercise")
    s_mistake = find(secs, "common mistake")
    s_fac = find(secs, "facilitator notes")
    s_quiz = find(secs, "check your understanding")
    s_mcheck = None
    try: s_mcheck = find(secs, "mentor checklist")
    except KeyError: pass

    guide_name = f"App guide {n} · {lesson_title}"
    status = (f"**Status: draft for review. Not published.** Split edition (decision D-5, 19 December 2026) of "
              f"[`../lessons/{fn}`](../lessons/{fn}), which stays the editable source and holds the reviewer notes. "
              f"Proposed lesson ID `{lid}`. Claim IDs in square brackets refer to `../FACT-AND-LINK-LEDGER.md`.")

    # ---------- body ----------
    phone_ptr = (f"The phone steps are in **{guide_name}** "
                 f"([`L{n}-app-guide.md`](L{n}-app-guide.md)), linked from this lesson. Do them after the field steps. "
                 f"Before you leave signal, open the app once and prepare fieldwork on this device; the app guide shows how, "
                 f"and what to do if a page will not open offline.")
    practice_ptr = (f"The practice garden numbers, two practice cases and the exercise are in **Practice sheet {n}** "
                    f"([`L{n}-practice.md`](L{n}-practice.md)), a printable download with the field card.")
    body_main = "\n\n".join([
        f"## 1. {strip_num(s_start[0])}\n\n{clean(s_start[1])}",
        f"## 2. {strip_num(s_field[0])}\n\n{clean(s_field[1])}",
        f"## 3. On the phone\n\n{phone_ptr}\n\n{practice_ptr}",
        f"## 4. {strip_num(s_value[0])}\n\n{clean(s_value[1])}",
        f"## 5. {strip_num(s_mistake[0])}\n\n{clean(s_mistake[1])}",
    ])
    quiz = clean(s_quiz[1])
    body_words = words(story + "\n" + body_main)
    quiz_words = words(quiz)
    page_words = body_words + quiz_words
    mins = math.ceil(page_words / 100)
    body = "\n\n".join(filter(None, [
        f"# Lesson {n} · {lesson_title}",
        status,
        f"**Reading time:** about {mins} minutes for this page, with the quiz (estimate at 100 words a minute, allowing for second-language readers). The app guide is extra reading.",
        fieldwork, youneed, story, "---", body_main, "---",
        "## Quiz (goes in the lesson's `quiz` field, three questions, decision D-6)\n\n" + quiz,
    ])) + "\n"
    open(os.path.join(out, f"L{n}-body.md"), "w").write(body)

    # ---------- app guide ----------
    phone = clean(s_phone[1])
    phone = re.sub(r'(?m)^### 4([a-z])\. ', lambda m: f"### {m.group(1).upper()}. ", phone)
    offline = clean(s_offline[1])
    guide = "\n\n".join([
        f"# {guide_name}",
        status.replace("Split edition", "App guide from the split edition"),
        f"*For the lesson **{lesson_title}** (`{lid}`). Read the lesson's field steps first. Screen names are as walked on 18 December 2026, and on 24 December for the four app fixes; check them again before publishing (`../REVIEWER-PHONE-CHECKLIST.md`).*",
        "---",
        f"## 1. {strip_num(s_phone[0])}\n\n{phone}",
        f"## 2. {strip_num(s_offline[0])}\n\n{offline}",
    ]) + "\n"
    guide = guide.replace("(see the harvest lesson, section 4b)", "(see App guide 3, part B)")
    gw = words(phone + offline)
    open(os.path.join(out, f"L{n}-app-guide.md"), "w").write(guide)

    # ---------- practice sheet ----------
    ex = clean(s_ex[1])
    ex = (ex.replace("(section 3)", "(the lesson's field steps)")
            .replace("(section 4)", f"({guide_name})")
            .replace("like the one in section 2", "like the one in section 1 of this sheet")
            .replace("(section 9 checklist)", "(the checklist in section 4 below)")
            .replace(" (4a).", " (App guide 3, part A).")
            .replace(" (4b).", " (App guide 3, part B).")
            .replace(" (4c, 4d).", " (App guide 3, parts C and D)."))
    psecs = [
        f"## 1. {strip_num(s_garden[0])}\n\n{clean(s_garden[1])}",
        f"## 2. {strip_num(s_cases[0])}\n\n{clean(s_cases[1])}",
        f"## 3. {strip_num(s_ex[0])}\n\n{ex}",
    ]
    if s_mcheck:
        psecs.append(f"## 4. {strip_num(s_mcheck[0])} (for the partner checking your report)\n\n{clean(s_mcheck[1])}")
    practice = "\n\n".join([
        f"# Practice sheet {n} · {lesson_title}",
        status.replace("Split edition", "Practice sheet from the split edition"),
        f"*Learner download (decision D-7). Use it with field card {n}. All names and numbers are fictional.*",
        "---",
    ] + psecs) + "\n"
    open(os.path.join(out, f"L{n}-practice.md"), "w").write(practice)

    mentor.append(f"### Lesson {n} · {lesson_title} (`{lid}`)\n\n{clean(s_fac[1])}")
    report.append((key, lid, body_words, quiz_words, page_words, mins, gw))

if "--mentor-notes" in sys.argv:
    print("\n\n".join(mentor))
    sys.exit()
for r in report:
    print("\t".join(map(str, r)))
