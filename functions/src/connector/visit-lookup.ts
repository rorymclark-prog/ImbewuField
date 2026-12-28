import { z } from 'zod';
import { assignedLearners } from './assigned-learners';
import type { Tool } from './authoring';
import { fail } from './policy';
import { fieldVisitParticipantRef } from './record-field-visit';
import type { ConnectorStorage } from './storage';

const normalise = (s:string) => s.normalize('NFC').trim().toLowerCase();

export function registerVisitLookup(tool:Tool,store:ConnectorStorage) {
  tool('find_visit_participant',
    'Match the exact full name supplied by the mentor to one current assigned participant. Use the private reference only for this visit. Cannot search by prefix, list the team or return contact details.',
    'field:visit-write', {name:z.string().trim().min(1).max(200)},false,
    ({name},context)=>store.db.runTransaction(async tx=>{
      const {assigned}=await assignedLearners(store,context,tx,'field:visit-write');
      const matches=assigned.filter(doc=>{
        const current=doc.data()?.full_name;
        return typeof current==='string' && normalise(current)===normalise(name);
      });
      if(matches.length!==1) fail('No unique match. Check the full name and assignment in your field team.',409);
      return {participantRef:fieldVisitParticipantRef(context,matches[0].id,matches[0].data()!.full_name)};
    },{readOnly:true}));
}
