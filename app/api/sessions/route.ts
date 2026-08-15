import { and, desc, eq } from "drizzle-orm";
import { ensureStudySchema, getDb } from "../../../db";
import { studySessions } from "../../../db/schema";

const devicePattern = /^[0-9a-f-]{36}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function getDeviceId(request: Request) {
  const value = request.headers.get("x-manabi-device")?.trim() ?? "";
  return devicePattern.test(value) ? value : null;
}

function errorResponse(error: unknown) {
  console.error("Study sessions API error", error);
  return Response.json({ error: "記録の保存先に接続できませんでした。少し待ってからもう一度お試しください。" }, { status: 500 });
}

export async function GET(request: Request) {
  const deviceId = getDeviceId(request);
  if (!deviceId) return Response.json({ error: "この端末を確認できませんでした。" }, { status: 400 });

  try {
    await ensureStudySchema();
    const rows = await getDb()
      .select({
        id: studySessions.id,
        studyDate: studySessions.studyDate,
        subject: studySessions.subject,
        minutes: studySessions.minutes,
        note: studySessions.note,
        createdAt: studySessions.createdAt,
      })
      .from(studySessions)
      .where(eq(studySessions.deviceId, deviceId))
      .orderBy(desc(studySessions.studyDate), desc(studySessions.id))
      .limit(500);

    return Response.json({ sessions: rows });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const deviceId = getDeviceId(request);
  if (!deviceId) return Response.json({ error: "この端末を確認できませんでした。" }, { status: 400 });

  try {
    const payload = (await request.json()) as {
      studyDate?: string;
      subject?: string;
      minutes?: number;
      note?: string;
    };
    const studyDate = payload.studyDate?.trim() ?? "";
    const subject = payload.subject?.trim() ?? "";
    const minutes = Number(payload.minutes);
    const note = payload.note?.trim() ?? "";

    if (!datePattern.test(studyDate)) return Response.json({ error: "日付を確認してください。" }, { status: 400 });
    if (!subject || subject.length > 40) return Response.json({ error: "学習内容を確認してください。" }, { status: 400 });
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return Response.json({ error: "勉強時間は1〜1440分で入力してください。" }, { status: 400 });
    if (note.length > 120) return Response.json({ error: "ひとことは120文字以内で入力してください。" }, { status: 400 });

    await ensureStudySchema();
    const [session] = await getDb()
      .insert(studySessions)
      .values({ deviceId, studyDate, subject, minutes, note })
      .returning({
        id: studySessions.id,
        studyDate: studySessions.studyDate,
        subject: studySessions.subject,
        minutes: studySessions.minutes,
        note: studySessions.note,
        createdAt: studySessions.createdAt,
      });

    return Response.json({ session }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  const deviceId = getDeviceId(request);
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!deviceId) return Response.json({ error: "この端末を確認できませんでした。" }, { status: 400 });
  if (!Number.isInteger(id) || id < 1) return Response.json({ error: "削除する記録を確認できませんでした。" }, { status: 400 });

  try {
    await ensureStudySchema();
    await getDb().delete(studySessions).where(and(eq(studySessions.id, id), eq(studySessions.deviceId, deviceId)));
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
