import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { act,type ReactTestInstance } from 'react-test-renderer';
import { actualUpdateUi,actualBuildInfo,updateNodeText ,withArchivedReleaseTour} from './update-ui-renderer.ts';
import { controlLocales,controlT } from './control-icon-renderers.ts';
import { loadUpdateCopy,updateDescription,cleanUpdateCopy,updateTourSources,type UpdateCopy } from '../lib/update-copy.ts';
import { updateDateLabel } from '../lib/update-copy-date.ts';
import { recordsMonthLong } from '../lib/records-months.ts';
import { RELEASE_NOTES,visibleNotes,visibleUpdateTour } from '../lib/release-notes.ts';
import { UPDATE_GUIDE_KEY,OPEN_UPDATE_GUIDE_EVENT } from '../lib/update-tour.ts';
import { beforeUpdateNoticeTranslations,beforeUpdateNoticeDictionary,beforeAccountTranslations, beforeCommunityProfileTranslations,beforeCommunityMemberTranslations,beforeCommunityThreadTranslations ,beforePhotoViewerTranslations} from './ui-dictionary-preservation.ts';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const packet=JSON.parse(read('docs/translation/four-language-completion/update-notice-drafts.json'));
const langs=['zu','st','ts','ve']as const;
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const tokens=(s:string)=>(s.match(/\{[^{}]+\}|\d+(?:[.,]\d+)?/g)??[]).sort();

type NativeLanguage=(typeof langs)[number];
type UpdateUi=Awaited<ReturnType<typeof actualUpdateUi>>;
const unavailableSource='New deployment description absent from this bundle';
const copyRows=(h:UpdateUi)=>h.renderer.root.findAll(node=>typeof node.type==='function'&&typeof node.props.source==='string');
function assertCopyRow(row:ReactTestInstance,lang:NativeLanguage,copy:UpdateCopy){
 const source=row.props.source as string,native=updateDescription(copy,source);
 assert.ok(row.findAllByType('span').some(span=>span.props.lang===(native===source?'en':lang)&&updateNodeText(span)===native),'the exact available text has its honest language tag');
 if(native===source)assert.equal(updateNodeText(row),source,'missing copy remains source English without an obsolete native addition');
 else assert.ok(row.findAllByType('small').some(backing=>backing.props.lang==='en'&&updateNodeText(backing).includes(source)&&updateNodeText(backing).includes(controlT(lang)('offlineSourceLabel'))),'native descriptions retain their labelled English backing');
}
function assertHistoryAvailability(h:UpdateUi,lang:NativeLanguage,copy:UpdateCopy){
 const rows=copyRows(h);assert.ok(rows.length,'the history fixture must render actual description components');
 for(const row of rows)assertCopyRow(row,lang,copy);
 const missing=rows.some(row=>updateDescription(copy,row.props.source)===row.props.source);
 assert.equal(h.renderer.root.findAllByProps({role:'note'}).some(note=>updateNodeText(note)===controlT(lang)('updatesEnglishGap')),missing,'the English-gap notice follows displayed source coverage, not the release date');
}
async function existingNativeSource(languages:readonly NativeLanguage[]){
 const copies=new Map<NativeLanguage,UpdateCopy>();for(const lang of languages)copies.set(lang,await loadUpdateCopy(lang));
 const source=(packet.historyBefore as typeof RELEASE_NOTES).flatMap(note=>note.changes).find(source=>{
  const values=languages.map(lang=>updateDescription(copies.get(lang)!,source));
  return values.every(native=>native!==source)&&new Set(values).size===languages.length;
 });
 assert.ok(source,'the archived fixture must contain genuine published native wording for each tested language');
 for(const lang of languages)assert.notEqual(updateDescription(copies.get(lang)!,source),source,'an English fallback cannot satisfy a native-copy adverse control');
 if(languages.length>1)assert.equal(new Set(languages.map(lang=>updateDescription(copies.get(lang)!,source))).size,languages.length,'late-language controls require distinguishable real native descriptions');
 return{source,copies};
}
function oneHistorySource(source:string):typeof RELEASE_NOTES{
 const original=(packet.historyBefore as typeof RELEASE_NOTES).find(note=>note.changes.includes(source));assert.ok(original);
 return[{...original,changes:[source]}];
}

test('update drafts preserve source history, existing control wording, quantities and original locale bytes',async()=>{
 // New releases prepend entries; the full original archived suffix must stay exact.
 assert.deepEqual(RELEASE_NOTES.slice(-packet.historyBefore.length),packet.historyBefore,'the complete archived source, order, dates, links and tours survive');
 assert.equal(hash(read('lib/i18n.tsx')),packet.sourceSha256['lib/i18n.tsx']);
 for(const lang of langs){
  const t=controlT(lang),copy=await loadUpdateCopy(lang);
  for(const row of packet.entries){assert.equal(controlT('en')(row.key),row.english);if(typeof row[lang]==='string'){assert.equal(t(row.key),row[lang]);assert.deepEqual(tokens(row[lang]),tokens(row.english));}}
  for(const row of packet.sourceControls)if(!packet.entries.some((r:any)=>r.key===row.key&&typeof r[lang]==='string'))assert.equal(controlLocales[lang][row.key]??null,row[lang]);
  for(const row of packet.bodyEntries){assert.equal(updateDescription(copy,row.english),row[lang]);assert.notEqual(row[lang],row.english);assert.deepEqual(tokens(row[lang]),tokens(row.english));}
  // New releases may honestly ship English before a reviewed native pair exists.
  // Preserve the original captured translations above; current availability is per exact source.
  const announced=[...visibleNotes(),...updateTourSources(visibleUpdateTour())],available=cleanUpdateCopy(copy,announced,lang,lang);
  for(const source of announced){
   if(Object.hasOwn(available,source)){assert.notEqual(updateDescription(copy,source),source);assert.equal(updateDescription(copy,source),available[source]);}
   else assert.equal(updateDescription(copy,source),source,'an unavailable exact-source translation stays English');
  }
  const source=beforeAccountTranslations(beforeCommunityProfileTranslations(beforeCommunityMemberTranslations(beforeCommunityThreadTranslations(beforePhotoViewerTranslations(read(`lib/locales/${lang}.ts`),lang),lang),lang),lang),lang);assert.equal(hash(beforeUpdateNoticeTranslations(source,lang)),packet.sourceSha256[`lib/locales/${lang}.ts`]);
  const broken=source.replace(JSON.stringify(t('updatesIntro')),JSON.stringify('Changed unlisted text'));assert.equal(beforeUpdateNoticeTranslations(broken,lang),broken);
  const partial={...controlLocales[lang]};delete partial.updatesIntro;assert.equal(beforeUpdateNoticeDictionary(partial,lang),partial);
  const lesson={...controlLocales[lang],studentContinue:'changed learning'};assert.equal((beforeUpdateNoticeDictionary(lesson,lang)as any).studentContinue,'changed learning');
 }
});

test('native update data never substitutes a different source, language, quantity, placeholder or inherited property',()=>{
 const source='Read {count} records, code 500';
 assert.equal(updateDescription({[source]:'Hlaya {count} tirhekhodo, khodi 501'},source),source);
 assert.equal(updateDescription({[source]:'Hlaya tirhekhodo, khodi 500'},source),source);
 const valid={[source]:'Hlaya {count} tirhekhodo, khodi 500',other:'extra'};
 assert.deepEqual(cleanUpdateCopy(valid,[source],'ts','ts'),{[source]:valid[source]});
 assert.deepEqual(cleanUpdateCopy(valid,[source],'st','ts'),{});
 assert.deepEqual(cleanUpdateCopy(Object.create(valid),[source],'ts','ts'),{});
 assert.equal(updateDescription({},'Older source that has no draft'),'Older source that has no draft');
});

test('displayed update dates retain original day/year/group identity and use the shared month authority',()=>{
 for(const lang of langs)assert.equal(updateDateLabel('21 October 2026',lang),`21 ${recordsMonthLong(lang,10)} 2026`);
 for(const value of ['31 February 2026','21 Octagon 2026','Recent changes','October 2026'])assert.equal(updateDateLabel(value,'ts'),value);
 assert.equal(updateDateLabel('21 October 2026','en'),'21 October 2026');
});

for(const lang of langs)test(`${lang}: real update banner keeps manual refresh, native controls, source backing and new-build authority`,async()=>{
 // This positive guide case uses an explicit real archived announcement.
 return withArchivedReleaseTour(async()=>{
 const h=await actualUpdateUi(lang),t=controlT(lang);try{
  assert.equal(h.calls.reload,0);assert.equal(h.calls.worker,1);assert.ok(h.text().includes(t('updateBannerReady').replace('{sha}',' · qa-new-build')));assert.ok(h.text().includes(t('updatesTranslationDraft')));
  await h.click('updateBannerWhatChangedAria');assert.ok(h.text().includes(t('updatesDraftNotice')));
  const copy=await loadUpdateCopy(lang);for(const line of visibleNotes().slice(0,2)){assert.ok(h.text().includes(updateDescription(copy,line)));assert.ok(h.text().includes(line));}
  await h.buttonText(t('updateBannerShowMore').replace('{count}',String(visibleNotes().length-2)));for(const line of visibleNotes())assert.ok(h.text().includes(updateDescription(copy,line)));
  await h.language(lang==='ts'?'ve':'ts');const next=lang==='ts'?'ve':'ts';assert.ok(h.text().includes(controlT(next)('updatesDraftNotice')));assert.equal(h.calls.reload,0);
  await h.timer(9000);assert.equal(h.renderer.root.findAllByProps({'aria-label':controlT(next)('updateBannerWhatChangedAria')}).length,1,'the original collapse timer remains');
  await h.click('updateBannerWhatChangedAria');await h.buttonText(controlT(next)('updateBannerRefreshButton'));
  assert.equal(h.calls.reload,1);const saved=JSON.parse(h.session.get(UPDATE_GUIDE_KEY)!);assert.equal(saved.sha,'qa-new-build');assert.deepEqual(saved.stops,visibleUpdateTour());assert.equal(saved.phase,'offer');assert.equal(saved.index,0);
 }finally{await h.dispose();}

 });
});

test('a newly published empty native set leaves its source English instead of restoring an older local draft',async()=>{
 // The newest note need not have a local draft. Use a genuinely translated
 // archived source so a forbidden fallback to that old draft can actually fail.
 const known=await existingNativeSource(['ts']),notes=[known.source];
 const h=await actualUpdateUi('ts',{server:async language=>({sha:'qa-new-build',notes,tour:[],copyLanguage:language,copy:{}})});
 try{await h.click('updateBannerWhatChangedAria');assert.ok(h.text().includes(notes[0]));assert.ok(!h.text().includes(updateDescription(await loadUpdateCopy('ts'),notes[0])));assert.ok(h.text().includes(controlT('ts')('updatesEnglishGap')));for(const row of copyRows(h))assertCopyRow(row,'ts',{});}finally{await h.dispose();}
 const raw=unavailableSource;const native='Nhlamuselo ya deployment leyintshwa';
 const x=await actualUpdateUi('ts',{server:async language=>({sha:'qa-new-build',notes:[raw],tour:[],copyLanguage:language,copy:{[raw]:native}})});
 try{await x.click('updateBannerWhatChangedAria');assert.ok(x.text().includes(native));assert.ok(x.text().includes(raw));}finally{await x.dispose();}
});

test('dismissal suppresses the notice, pitch stays unobstructed, and offline fallback remains lazy',async()=>{
 const h=await actualUpdateUi('st');try{await h.click('updateBannerDismissAria');assert.equal(h.renderer.toJSON(),null);assert.equal(h.calls.reload,0);}finally{await h.dispose();}
 const pitch=await actualUpdateUi('st',{path:'/pitch'});try{assert.equal(pitch.renderer.toJSON(),null);assert.equal(pitch.calls.worker,1);}finally{await pitch.dispose();}
 const x=await actualUpdateUi('ts',{waiting:true,server:async()=>{throw Error('offline');}});try{assert.equal(x.calls.lazy,1);await x.click('updateBannerWhatChangedAria');assert.ok(x.text().includes(updateDescription(await loadUpdateCopy('ts'),visibleNotes()[0])));}finally{await x.dispose();}
});

for(const lang of langs)test(`${lang}: current guide follows original destinations and progress while descriptions change language`,async()=>{
 // This positive guide case uses an explicit real archived announcement.
 return withArchivedReleaseTour(async()=>{
 const stops=visibleUpdateTour(),guide={sha:'qa-current-build',stops,phase:'offer',index:0};const h=await actualUpdateUi(lang,{kind:'guide',guide}),t=controlT(lang);
 try{
  assert.ok(h.text().includes(t('updateGuideOfferTitle')));assert.ok(h.text().includes(t('updateGuideOfferBody')));assert.ok(h.text().includes(t('updatesDraftNotice')));
  h.panels.at(-1)!.scrollTop=500;await h.buttonText(t('settingsGuideMe'));assert.equal(h.panels.at(-1)!.scrollTop,0,'a new stop reveals its heading after a long offer was scrolled');const copy=await loadUpdateCopy(lang);assert.ok(h.text().includes(updateDescription(copy,stops[0].title)));assert.equal(h.renderer.root.findByProps({'aria-label':t('updateGuideOpenPage')}).props.href,stops[0].href);
  await h.path(stops[0].href);assert.ok(h.text().includes(t('updateGuideContinue').replace('{index}','1').replace('{total}',String(stops.length))));
  await h.actionLabel(t('updateGuideContinue').replace('{index}','1').replace('{total}',String(stops.length)));
  await h.language('ts');assert.ok(h.text().includes(controlT('ts')('updateGuideArrived')));
  const saved=JSON.parse(h.session.get(UPDATE_GUIDE_KEY)!);assert.deepEqual(saved.stops,stops,'translated text never enters guide storage');
  await h.click('updateGuideNext');assert.equal(JSON.parse(h.session.get(UPDATE_GUIDE_KEY)!).index,1);
  // Photograph and sharing checks both visit Account. Arrival still minimizes the guide;
  // its native Continue action must reopen the next stop before Previous can be used.
  if(stops[1].href.split('#')[0]===stops[0].href.split('#')[0]){
   const nextContinue=controlT('ts')('updateGuideContinue').replace('{index}','2').replace('{total}',String(stops.length));
   assert.ok(h.text().includes(nextContinue));await h.actionLabel(nextContinue);
  }
  await h.click('updateGuidePrevious');assert.equal(JSON.parse(h.session.get(UPDATE_GUIDE_KEY)!).index,0);await h.actionLabel(controlT('ts')('updateGuideContinue').replace('{index}','1').replace('{total}',String(stops.length)));await h.click('updateGuideStop');assert.ok(!h.session.has(UPDATE_GUIDE_KEY));
 }finally{await h.dispose();}

 });
});

test('history reflects actual native coverage, older history remains reachable source, and Simple keeps its original limit',async()=>{
 for(const lang of langs){const h=await actualUpdateUi(lang,{kind:'history'}),t=controlT(lang);try{
  assert.ok(h.text().includes(t('navWhatsNew')));assert.ok(h.text().includes(t('updatesIntro')));
  // A recent date does not grant translation coverage. Newly added English and
  // already-paired descriptions share the same source-backed disclosure rule.
  assertHistoryAvailability(h,lang,await loadUpdateCopy(lang));
  assert.equal(h.renderer.root.findAllByType('section').length,5);await h.buttonText(t('updatesShowOlder'));assert.ok(h.text().includes(t('updatesEnglishGap')));assert.ok(h.renderer.root.findAllByType('section').length>5);assert.ok(h.text().includes(RELEASE_NOTES.at(-1)!.changes.at(-1)!));assert.deepEqual(h.renderer.root.findAllByType('li').map(li=>li.find(n=>typeof n.type==='function'&&typeof n.props.source==='string').props.source),RELEASE_NOTES.flatMap(n=>n.changes),'every archived description remains in its original order');
  // Wave 15 (ux-09) gives Simple the same disclosure, so an opened history stays open and Show fewer
  // returns Simple to its original three-day limit.
  await h.level(true);assert.ok(h.renderer.root.findAllByType('section').length>5);await h.buttonText(t('updatesShowFewer'));assert.equal(h.renderer.root.findAllByType('section').length,3);assert.ok(h.renderer.root.findAllByType('button').some(b=>updateNodeText(b)===t('updatesShowOlder')));
 }finally{await h.dispose();}}
});

for(const lang of langs)test(`${lang}: full, partial and withdrawn native history copy retain honest source coverage`,async()=>{
 const known=await existingNativeSource([lang]),copy=known.copies.get(lang)!,native=updateDescription(copy,known.source);
 assert.notEqual(native,known.source);assert.equal(updateDescription(copy,unavailableSource),unavailableSource);
 const complete=await actualUpdateUi(lang,{kind:'history',historyNotes:oneHistorySource(known.source)});
 try{assertHistoryAvailability(complete,lang,copy);assert.ok(complete.text().includes(native));assert.equal(complete.calls.reload,0);}finally{await complete.dispose();}
 const partialNotes=oneHistorySource(known.source);partialNotes[0]={...partialNotes[0],changes:[known.source,unavailableSource]};
 const partial=await actualUpdateUi(lang,{kind:'history',historyNotes:partialNotes});
 try{assertHistoryAvailability(partial,lang,copy);assert.ok(partial.text().includes(native));assert.ok(partial.text().includes(unavailableSource));}finally{await partial.dispose();}
 // This exact source has a real local draft, but the current chunk omits it.
 // Falling back to the bundled value would wrongly relabel English as available.
 const withheld={...copy};delete withheld[known.source];
 const unavailable=await actualUpdateUi(lang,{kind:'history',historyNotes:oneHistorySource(known.source),loader:async()=>withheld});
 try{assertHistoryAvailability(unavailable,lang,withheld);assert.ok(unavailable.text().includes(known.source));assert.ok(!unavailable.text().includes(native));assert.equal(unavailable.calls.reload,0);}finally{await unavailable.dispose();}
});

async function assertBuildInfoAnnouncementCopy(requireNative:boolean){
 const original=await(await actualBuildInfo()).json();
 assert.deepEqual(Object.keys(original).sort(),['branch','notes','sha','source','tour']);
 assert.equal(original.branch,'qa-branch');assert.equal(original.sha,'1234567');assert.equal(original.source,'env');
 assert.deepEqual(original.notes,visibleNotes());assert.deepEqual(original.tour,visibleUpdateTour());
 const allowed=[...visibleNotes(),...updateTourSources(visibleUpdateTour())];
 for(const lang of langs){
  const copy=await loadUpdateCopy(lang),data=await(await actualBuildInfo(lang)).json();
  const expected=Object.fromEntries(allowed.flatMap(source=>{
   const native=updateDescription(copy,source);return native===source?[]:[[source,native]];
  }));
  assert.deepEqual(Object.keys(data).sort(),['branch','copy','copyLanguage','notes','sha','source','tour']);
  assert.equal(data.branch,original.branch);assert.equal(data.sha,original.sha);assert.equal(data.source,original.source);
  assert.equal(data.copyLanguage,lang);assert.deepEqual(data.notes,original.notes);assert.deepEqual(data.tour,original.tour);
  for(const source of Object.keys(data.copy))assert.ok(allowed.includes(source),'only announced notes and tour descriptions may acquire native copy');
  assert.deepEqual(data.copy,expected,'the installing build serves every genuine available pair for this exact source and language, and no others');
  for(const source of allowed){
   assert.equal(updateDescription(data.copy,source),updateDescription(copy,source));
   if(!Object.hasOwn(expected,source))assert.equal(updateDescription(data.copy,source),source,'untranslated current announcements remain honest English');
  }
  if(requireNative){
   assert.ok(Object.keys(expected).length,'the real archived announcement must exercise available native route data');
   assert.ok(Object.keys(data.copy).length,'an empty provider reply cannot satisfy the native-positive route contract');
   const unannounced=Object.keys(copy).find(source=>!allowed.includes(source)&&updateDescription(copy,source)!==source);
   assert.ok(unannounced,'a genuine translated source outside this announcement makes stale-copy exclusion capable of failing');
   assert.equal(Object.hasOwn(data.copy,unannounced),false,'native history outside the announcement never leaks into build copy');
  }
 }
}

test('current deployment copy matches exact announcement coverage and retains build metadata even when native coverage is empty',async()=>{
 // New releases can legitimately move all native pairs outside the five-line
 // announcement. Coverage follows exact source identity, never a nonempty quota.
 await assertBuildInfoAnnouncementCopy(false);
});

test('a real archived announcement serves its available native pairs and excludes translated unannounced history',async()=>{
 await withArchivedReleaseTour(()=>assertBuildInfoAnnouncementCopy(true));
});

for(const lang of langs)test(`${lang}: the real discovery invitation and onboarding CTA retain their original actions`,async()=>{
 const t=controlT(lang),h=await actualUpdateUi(lang,{kind:'discovery'});
 try{assert.ok(h.text().includes(t('tourMenuTipTitle')));assert.ok(h.text().includes(t('tourMenuTipBodyBefore')+t('navTour')+t('tourMenuTipBodyAfter')));assert.ok(h.text().includes(t('updatesDraftNotice')));assert.equal(h.renderer.root.findByType('dialog').props.lang,lang);await h.click('tourMenuTipShowMenu');assert.equal(h.calls.menu,1);assert.equal(h.renderer.root.findAllByType('dialog').length,0);assert.equal(JSON.parse([...h.storage.values()][0]).menuTipDismissed,true);}finally{await h.dispose();}
 const sample=await actualUpdateUi(lang,{kind:'discovery',sample:true});try{assert.equal(sample.renderer.root.findAllByType('dialog').length,0);}finally{await sample.dispose();}
 const o=await actualUpdateUi(lang,{kind:'onboarding'});
 try{
  const modal=o.renderer.root.findByProps({role:'dialog','aria-modal':'true'});
  const title=modal.findByProps({id:modal.props['aria-labelledby']});
  assert.ok(updateNodeText(title));
  const languageButton=modal.findByProps({lang,'aria-pressed':false});
  assert.equal(languageButton.type,'button');
  await act(async()=>languageButton.props.onClick());
  assert.equal(languageButton.props['aria-pressed'],true);
  assert.equal(languageButton.props['data-autofocus'],'');
  assert.ok(o.text().includes(t('tourOnboardingCta')));
  await o.buttonText(t('tourOnboardingCta'));
  assert.deepEqual(o.calls.completed,[lang]);
  assert.deepEqual(o.calls.routes,['/tour']);
 }finally{await o.dispose();}
});

test('late native chunks cannot relabel a different selected language, and chunk failures disclose English source',async()=>{
 // Keep chunk-arrival proof independent of whichever release happens to be first.
 const known=await existingNativeSource(['st','ts']),source=known.source;
 const oldNative=updateDescription(known.copies.get('st')!,source),selectedNative=updateDescription(known.copies.get('ts')!,source);
 const pending=new Map<string,(copy:any)=>void>();const h=await actualUpdateUi('st',{kind:'history',historyNotes:oneHistorySource(source),loader:language=>new Promise(resolve=>pending.set(language,resolve))});
 try{
  assert.ok(h.text().includes(controlT('st')('updatesLoadingTranslations')));await h.language('ts');
  await act(async()=>pending.get('st')!(known.copies.get('st')!));
  assert.ok(!h.text().includes(oldNative));assert.ok(!h.text().includes(selectedNative));
  assertCopyRow(copyRows(h)[0],'ts',{});assert.ok(h.text().includes(controlT('ts')('updatesLoadingTranslations')));
  await act(async()=>pending.get('ts')!(known.copies.get('ts')!));
  assert.ok(h.text().includes(selectedNative));assert.ok(!h.text().includes(oldNative));
  assertHistoryAvailability(h,'ts',known.copies.get('ts')!);
 }finally{await h.dispose();}
 const failed=await actualUpdateUi('ve',{kind:'history',loader:async()=>{throw Error('chunk unavailable');}});try{assert.ok(failed.text().includes(controlT('ve')('updatesTranslationsUnavailable')));assert.ok(failed.text().includes(visibleNotes()[0]));assert.equal(failed.calls.reload,0);}finally{await failed.dispose();}
});

test('wrong-language and damaged new-build copy stays source, and hidden notices do not load native descriptions',async()=>{
 const source='Read 33 records';
 for(const reply of [{copyLanguage:'ve',copy:{[source]:'Vhalani 33 rekhodo'}},{copyLanguage:'ts',copy:{[source]:'Hlaya 34 tirhekhodo'}}]){
  const h=await actualUpdateUi('ts',{server:async()=>({sha:'qa-new-build',notes:[source],tour:[],...reply})});try{await h.click('updateBannerWhatChangedAria');assert.ok(h.text().includes(source));assert.ok(!h.text().includes(Object.values(reply.copy)[0]));assert.equal(h.calls.reload,0);}finally{await h.dispose();}
 }
 let loaded=0;const h=await actualUpdateUi('st',{path:'/pitch',loader:async()=>{loaded++;return{};}});try{assert.equal(loaded,0);assert.equal(h.calls.worker,1);}finally{await h.dispose();}
});
