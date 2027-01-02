import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import course from './course.generated.json';

type Language = 'en' | 'zu';
type Lesson = (typeof course.lessons)[number];
type Quiz = Lesson['en']['quiz'][number];

const languageOptions = [
  { id: 'en', name: 'English' },
  { id: 'zu', name: 'isiZulu' },
] as const;

const copy = {
  en: {
    offline: 'Study offline',
    minutes: 'min',
    lessons: 'Lessons',
    open: 'Open lesson',
    close: 'Close lesson',
    keyPoints: 'Key points',
    quiz: 'Check your understanding',
    correct: 'Correct',
    incorrect: 'Incorrect — see {answer}',
  },
  zu: {
    offline: 'Funda ungaxhunyiwe ku-inthanethi',
    minutes: 'imizuzu',
    lessons: 'Izifundo',
    open: 'Vula isifundo',
    close: 'Vala isifundo',
    keyPoints: 'Amaphuzu asemqoka',
    quiz: 'Hlola ukuthi ukuzwile yini',
    correct: 'Kulungile',
    incorrect: 'Akulungile — bona u-{answer}',
  },
} as const;

const isiZuluDraftBadge = 'Uhlaka lwesiZulu olungakabuyekezwa';
const isiZuluDraftNotice =
  'Lesi sifundo sesiZulu, kuhlanganise namaphuzu aso abalulekile nemibuzo yokuhlola, siwuhlaka olungakabuyekezwa. Asikagunyazwa umuntu okhuluma isiZulu kahle nomuntu obuyekeza ukulima kwasendaweni.';
const englishDraftNotice =
  'Exact English source is shown alongside the lesson and answers. The isiZulu draft has not received fluent-speaker or local-farming approval.';
const isiZuluFallbackNotice =
  'Lesi sifundo siboniswa ngesiNgisi ngoba umbhalo waso wesiZulu awukakulungeli ukusetshenziswa ngabafundi.';
const englishFallbackNotice =
  'English is shown because the isiZulu draft is unavailable or its checked English source no longer matches the current lesson.';

const forest = '#173f32';
const cream = '#faf8f1';
const ink = '#263d33';
const muted = '#4c6056';
const border = '#d9dfd4';
const ochre = '#77501b';

export default function Learn() {
  const [language, setLanguage] = useState<Language>('en');
  const labels = copy[language];
  const moduleText = course[language];
  const moduleDraft = language === 'zu' && course.zu.status === 'draft';
  const moduleFallback = language === 'zu' && course.zu.status === 'english-fallback';

  return (
    <View style={styles.screen}>
      <View style={styles.languageRow}>
        {languageOptions.map(option => {
          const selected = language === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setLanguage(option.id)}
              style={({ pressed }) => [styles.languageButton, selected && styles.languageSelected, pressed && styles.pressed]}
            >
              <Text
                accessibilityLanguage={option.id === 'zu' ? 'zu-ZA' : 'en-ZA'}
                style={[styles.languageText, selected && styles.languageTextSelected]}
              >
                {option.name}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.module}>
        <Text style={styles.offline}>{labels.offline} · {course.durationMins} {labels.minutes}</Text>
        <Text accessibilityRole="header" style={styles.moduleTitle}>{moduleText.title}</Text>
        <Text style={styles.moduleDescription}>{moduleText.description}</Text>
        {moduleFallback && <Text style={styles.hint}>Isihloko sesiNgisi</Text>}
        {moduleDraft && (
          <View style={styles.moduleSource}>
            <Text style={styles.offline}>{isiZuluDraftBadge} / Unreviewed isiZulu draft</Text>
            <EnglishSource>{course.en.title}</EnglishSource>
            <EnglishSource>{course.en.description}</EnglishSource>
          </View>
        )}
      </View>

      <Text accessibilityRole="header" style={styles.sectionTitle}>{labels.lessons}</Text>
      {course.lessons.map(lesson => <LessonCard key={lesson.id} lesson={lesson} language={language} />)}
    </View>
  );
}

function LessonCard({ lesson, language }: { lesson: Lesson; language: Language }) {
  const [expanded, setExpanded] = useState(false);
  const wantsIsiZulu = language === 'zu';
  const content = (wantsIsiZulu ? lesson.zu.content : null) ?? lesson.en;
  const draft = wantsIsiZulu && lesson.zu.status === 'draft';
  const fallback = wantsIsiZulu && lesson.zu.status === 'english-fallback';
  const labels = copy[language];

  return (
    <View style={styles.lesson}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(current => !current)}
        style={({ pressed }) => [styles.lessonToggle, pressed && styles.pressed]}
      >
        <View style={styles.lessonTitleGroup}>
          <Text style={styles.lessonTitle}>{content.title}</Text>
          <Text style={styles.hint}>{expanded ? labels.close : labels.open}</Text>
          {draft && <Text style={styles.draftLabel}>{isiZuluDraftBadge}</Text>}
          {fallback && <Text style={styles.hint}>Umbhalo wesiNgisi</Text>}
        </View>
        <Text accessible={false} importantForAccessibility="no" style={styles.toggleSymbol}>{expanded ? '−' : '+'}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.lessonContent}>
          {(draft || fallback) && (
            <View style={draft ? styles.draftNotice : styles.fallbackNotice}>
              <Text accessibilityLanguage="zu-ZA" style={styles.noteText}>{draft ? isiZuluDraftNotice : isiZuluFallbackNotice}</Text>
              <EnglishSource>{draft ? englishDraftNotice : englishFallbackNotice}</EnglishSource>
            </View>
          )}
          {draft && <EnglishSource>{lesson.en.title}</EnglishSource>}
          {content.body.split('\n\n').map((paragraph, index) => (
            <Text key={index} style={styles.bodyText}>{paragraph}</Text>
          ))}
          {draft && (
            <View style={styles.englishBody}>
              <Text accessibilityLanguage="en-ZA" accessibilityRole="header" style={styles.subheading}>Exact English source</Text>
              {lesson.en.body.split('\n\n').map((paragraph, index) => (
                <EnglishSource key={index}>{paragraph}</EnglishSource>
              ))}
            </View>
          )}

          <View style={styles.keyPoints}>
            <Text accessibilityRole="header" style={styles.subheading}>{labels.keyPoints}</Text>
            {content.keyPoints.map((point, index) => (
              <View key={index} style={styles.point}>
                <Text accessible={false} importantForAccessibility="no" style={styles.bullet}>•</Text>
                <View style={styles.pointText}>
                  <Text style={styles.bodyText}>{point}</Text>
                  {draft && <EnglishSource>{lesson.en.keyPoints[index]}</EnglishSource>}
                </View>
              </View>
            ))}
          </View>

          {content.quiz.length > 0 && (
            <View style={styles.quizList}>
              <Text accessibilityRole="header" style={styles.subheading}>{labels.quiz}</Text>
              {content.quiz.map((question, index) => (
                <QuizQuestion
                  key={index}
                  question={question}
                  english={draft ? lesson.en.quiz[index] : undefined}
                  language={language}
                />
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function QuizQuestion({ question, english, language }: { question: Quiz; english?: Quiz; language: Language }) {
  const [selected, setSelected] = useState<number | null>(null);
  const revealed = selected !== null;
  const labels = copy[language];

  return (
    <View style={styles.quizCard}>
      <Text style={styles.question}>{question.q}</Text>
      {english && <EnglishSource>{english.q}</EnglishSource>}
      {question.options.map((option, index) => {
        const correct = revealed && index === question.correct;
        const chosen = selected === index;
        return (
          <Pressable
            key={index}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen, disabled: revealed }}
            disabled={revealed}
            onPress={() => setSelected(index)}
            style={({ pressed }) => [
              styles.option,
              correct && styles.optionCorrect,
              chosen && !correct && styles.optionIncorrect,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.optionText}>{String.fromCharCode(65 + index)}. {option}</Text>
            {english && <EnglishSource>{english.options[index]}</EnglishSource>}
          </Pressable>
        );
      })}
      {revealed && (
        <View accessibilityLiveRegion="polite" style={styles.feedback}>
          <Text style={styles.feedbackTitle}>
            {selected === question.correct
              ? labels.correct
              : labels.incorrect.replace('{answer}', String.fromCharCode(65 + question.correct))}
          </Text>
          <Text style={styles.bodyText}>{question.rationale}</Text>
          {english && <EnglishSource>{english.rationale}</EnglishSource>}
        </View>
      )}
    </View>
  );
}

function EnglishSource({ children }: { children: string }) {
  return <Text accessibilityLanguage="en-ZA" style={styles.englishSource}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { gap: 14, paddingBottom: 8 },
  languageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  languageButton: {
    minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8,
    borderRadius: 24, borderWidth: 1, borderColor: border, backgroundColor: cream,
  },
  languageSelected: { backgroundColor: forest, borderColor: forest },
  languageText: { color: forest, fontSize: 15, fontWeight: '700' },
  languageTextSelected: { color: '#ffffff' },
  pressed: { opacity: 0.76 },
  module: { backgroundColor: '#eaf0e8', borderRadius: 18, padding: 18, gap: 9 },
  moduleTitle: { color: forest, fontSize: 26, fontWeight: '700' },
  moduleDescription: { color: ink, fontSize: 16, lineHeight: 23 },
  moduleSource: { gap: 4, paddingTop: 6 },
  offline: { color: ochre, fontSize: 13, fontWeight: '700' },
  sectionTitle: { color: forest, fontSize: 20, fontWeight: '700', marginTop: 3 },
  lesson: { backgroundColor: cream, borderRadius: 16, borderWidth: 1, borderColor: border },
  lessonToggle: {
    minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, padding: 15, borderRadius: 16,
  },
  lessonTitleGroup: { flex: 1, gap: 5 },
  lessonTitle: { color: forest, fontSize: 17, fontWeight: '700' },
  hint: { color: muted, fontSize: 14 },
  draftLabel: { color: ochre, fontSize: 13, fontWeight: '600' },
  toggleSymbol: { color: forest, fontSize: 23, fontWeight: '500' },
  lessonContent: { borderTopWidth: 1, borderColor: border, padding: 15, gap: 14 },
  draftNotice: { padding: 12, borderRadius: 10, backgroundColor: '#f5e9d4', gap: 7 },
  fallbackNotice: { padding: 12, borderRadius: 10, backgroundColor: '#ebeee8', gap: 7 },
  noteText: { color: ink, fontSize: 14, lineHeight: 20 },
  bodyText: { color: ink, fontSize: 16, lineHeight: 24 },
  englishSource: { color: muted, fontSize: 14, lineHeight: 21 },
  englishBody: { gap: 8, paddingLeft: 10, borderLeftWidth: 2, borderColor: '#b5c3b4' },
  subheading: { color: forest, fontSize: 16, fontWeight: '700' },
  keyPoints: { backgroundColor: '#eaf0e8', borderRadius: 12, padding: 12, gap: 9 },
  point: { flexDirection: 'row', gap: 8 },
  pointText: { flex: 1, gap: 4 },
  bullet: { color: forest, fontSize: 16, lineHeight: 24 },
  quizList: { gap: 10 },
  quizCard: { padding: 12, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: border },
  question: { color: ink, fontSize: 16, fontWeight: '600', lineHeight: 23 },
  option: {
    minHeight: 48, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 8, borderWidth: 1, borderColor: '#c4cec4', gap: 4,
  },
  optionText: { color: ink, fontSize: 15, lineHeight: 22 },
  optionCorrect: { backgroundColor: '#e5eee3', borderColor: '#678168' },
  optionIncorrect: { backgroundColor: '#f5e9d4', borderColor: '#aa7b3b' },
  feedback: { padding: 10, gap: 5, borderRadius: 8, backgroundColor: '#ebeee8' },
  feedbackTitle: { color: forest, fontSize: 15, fontWeight: '700' },
});
