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
    if (!lead?.place_id || !lead?.company_name) return NextResponse.json({ error: 'Lead name and place ID are required' }, { status: 400 });
    const dupes = await findDuplicates({ company_name: lead.company_name, website: lead.website || '', phone: lead.phone || '' }, user.id);
    if (dupes.some((d: any) => d.id !== lead.id)) return NextResponse.json({ success: true, isDuplicate: true });
    await saveLead(lead, user.id);
    return NextResponse.json({ success: true, isDuplicate: false });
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
    if (notes !== undefined) await updateLeadNotes(id, String(notes).slice(0, 5000), user.id);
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
