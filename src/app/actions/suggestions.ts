'use server';

// "Suggest a Website Change" (owner, 2026-12-08): any signed-in member (admins too) sends an idea or a problem about the
// website from the pop-up in the Support menu or on the Contact Us page. It is saved in website_suggestions as 'new'; a
// daily scheduled check picks up the new ones. No email is sent.

import { requireMember } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fieldErrors, formToObject, websiteSuggestionSchema, type ActionState } from '@/lib/validation';

export async function sendWebsiteSuggestion(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireMember('/support');
  const values = formToObject(formData);
  const parsed = websiteSuggestionSchema.safeParse(values);
  if (!parsed.success) {
    return { status: 'error', message: 'Please check the highlighted fields.', errors: fieldErrors(parsed.error), values };
  }
  const name = `${viewer.profile.first_name} ${viewer.profile.last_name}`.trim().slice(0, 120) || 'Member';
  const supabase = await createClient();
  const { error } = await supabase.from('website_suggestions').insert({
    kind: parsed.data.kind,
    area: parsed.data.area ?? null,
    suggestion: parsed.data.suggestion,
    page_path: parsed.data.pagePath ?? null,
    submitted_by: viewer.userId,
    submitter_name: name,
  });
  if (error) return { status: 'error', message: 'Something went wrong. Please try again.', values };
  return {
    status: 'success',
    message: 'Thank you! Your suggestion was sent to the website team. They check new suggestions every day.',
  };
}
