import { NextRequest, NextResponse } from 'next/server';
import { getAllLeads, saveLead, deleteLead, updateLeadStatus, updateLeadNotes, findDuplicates } from '@/lib/db';
import { requireSession } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const { user, response } = await requireSession(req);
  if (!user) return response;
  try { return NextResponse.json({ leads: await getAllLeads(user.id) }); }
  catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const { user, response } = await requireSession(req);
  if (!user) return response;
  try {
    const lead = await req.json();
    if (!lead || typeof lead !== 'object' || typeof lead.place_id !== 'string' || typeof lead.company_name !== 'string' || !lead.place_id.trim() || !lead.company_name.trim()) return NextResponse.json({ error: 'Lead name and place ID are required' }, { status: 400 });
    if (lead.place_id.length > 300 || lead.company_name.trim().length > 200) return NextResponse.json({ error: 'Lead fields exceed the allowed length' }, { status: 400 });
    const dupes = await findDuplicates({ company_name: lead.company_name, website: lead.website || '', phone: lead.phone || '', address: lead.address || '' }, user.id);
    if (dupes.some((d: any) => d.id !== lead.id)) return NextResponse.json({ success: true, isDuplicate: true });
    const inserted = await saveLead(lead, user.id);
    return NextResponse.json({ success: true, isDuplicate: !inserted });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function PATCH(req: NextRequest) {
  const { user, response } = await requireSession(req);
  if (!user) return response;
  try {
    const { id, status, notes } = await req.json();
    if (!id) return NextResponse.json({ error: 'Lead ID is required' }, { status: 400 });
    if (status !== undefined) {
      const allowed = ['New', 'Contacted', 'Qualified', 'Closed', 'Not Interested'];
      if (!allowed.includes(status)) return NextResponse.json({ error: 'Invalid pipeline status' }, { status: 400 });
      await updateLeadStatus(id, status, user.id);
    }
    if (notes !== undefined) {\n      if (typeof notes !== 'string' || notes.length > 5000) return NextResponse.json({ error: 'Notes must be text up to 5,000 characters' }, { status: 400 });\n      await updateLeadNotes(id, notes, user.id);\n    }\n    if (status === undefined && notes === undefined) return NextResponse.json({ error: 'No valid lead changes supplied' }, { status: 400 });
    return NextResponse.json({ success: true });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function DELETE(req: NextRequest) {
  const { user, response } = await requireSession(req);
  if (!user) return response;
  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'Lead ID is required' }, { status: 400 });
    await deleteLead(id, user.id);
    return NextResponse.json({ success: true });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
