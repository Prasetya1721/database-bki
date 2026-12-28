import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { hasPermission } from "@/lib/rbac";
import {
  appendAudit,
  mutateDb,
  notifyPortalCompany,
  planRemindersForCertificate,
  syncCertificateStatus,
} from "@/lib/server/db";
import { getSessionStaff } from "@/lib/server/session";
import { Certificate } from "@/lib/types";

export async function POST(req: Request) {
  const user = await getSessionStaff();
  if (!user) return NextResponse.json({ error: "Sesi berakhir" }, { status: 401 });
  if (!hasPermission(user.role, "certificate:write")) {
    return NextResponse.json({ error: "Izin tambah sertifikat ditolak." }, { status: 403 });
  }

  const body = await req.json();
  const isBatch = Array.isArray(body.items);
  const rawItems: Record<string, unknown>[] = isBatch ? body.items : [body];

  if (rawItems.length === 0) {
    return NextResponse.json(
      { error: "Minimal satu data sertifikat wajib diisi." },
      { status: 400 }
    );
  }
  if (rawItems.length > 100) {
    return NextResponse.json(
      { error: "Maksimal 100 sertifikat dapat disimpan dalam satu kali kirim." },
      { status: 400 }
    );
  }

  const sharedCompanyId = String(body.company_id ?? "").trim();
  const sharedOrderId = body.order_id ? String(body.order_id).trim() : null;
  const sharedRenewedFromId = body.renewed_from_id
    ? String(body.renewed_from_id).trim()
    : null;
  const sharedAoId = body.account_officer_id
    ? String(body.account_officer_id).trim()
    : "";

  const normalizedItems = rawItems.map((item, idx) => ({
    rowNo: idx + 1,
    companyId: String(item.company_id ?? sharedCompanyId).trim(),
    typeId: String(item.certificate_type_id ?? body.certificate_type_id ?? "").trim(),
    certNumber: String(item.certificate_number ?? "").trim(),
    registerNo: item.register_no ? String(item.register_no).trim() : null,
    inspectorName: item.inspector_name
      ? String(item.inspector_name).trim()
      : null,
    objectDescription: item.object_description
      ? String(item.object_description).trim()
      : null,
    keterangan: item.keterangan ? String(item.keterangan).trim() : null,
    location: item.location ? String(item.location).trim() : null,
    issueDate: String(item.issue_date ?? body.issue_date ?? "").trim(),
    validUntil: String(item.valid_until ?? body.valid_until ?? "").trim(),
    nextInspectionDate: item.next_inspection_date
      ? String(item.next_inspection_date).trim()
      : null,
    accountOfficerId:
      String(item.account_officer_id ?? sharedAoId).trim() || null,
    renewedFromId: item.renewed_from_id
      ? String(item.renewed_from_id).trim()
      : idx === 0
        ? sharedRenewedFromId
        : null,
  }));

  const seenBatchKeys = new Set<string>();
  for (const item of normalizedItems) {
    if (
      !item.companyId ||
      !item.typeId ||
      !item.certNumber ||
      !item.issueDate ||
      !item.validUntil
    ) {
      return NextResponse.json(
        {
          error: isBatch
            ? `Baris #${item.rowNo}: Perusahaan, jenis sertifikasi, nomor sertifikat, tanggal terbit, dan tanggal expired wajib diisi.`
            : "Perusahaan, jenis sertifikasi, nomor, tanggal terbit, dan tanggal berlaku wajib diisi.",
        },
        { status: 400 }
      );
    }

    if (item.validUntil <= item.issueDate) {
      return NextResponse.json(
        {
          error: isBatch
            ? `Baris #${item.rowNo} (${item.certNumber}): Tanggal expired harus setelah tanggal terbit.`
            : "Tanggal berlaku sampai harus setelah tanggal terbit.",
        },
        { status: 400 }
      );
    }

    const batchKey = `${item.typeId}::${item.certNumber.toLowerCase()}`;
    if (seenBatchKeys.has(batchKey)) {
      return NextResponse.json(
        {
          error: `Nomor sertifikat "${item.certNumber}" duplikat di dalam daftar pengisian (Baris #${item.rowNo}).`,
        },
        { status: 400 }
      );
    }
    seenBatchKeys.add(batchKey);
  }

  try {
    const created = await mutateDb(
      (db) => {
        // Validasi seluruh item sebelum menulis agar penyimpanan multi bersifat atomik
        const resolved = normalizedItems.map((item) => {
          const company = db.companies.find(
            (c) => c.id === item.companyId && !c.deleted_at
          );
          if (!company) {
            throw new Error(
              isBatch
                ? `Baris #${item.rowNo}: Perusahaan tidak ditemukan.`
                : "Perusahaan tidak ditemukan."
            );
          }
          const cType = db.certificate_types.find((t) => t.id === item.typeId);
          if (!cType) {
            throw new Error(
              isBatch
                ? `Baris #${item.rowNo}: Jenis sertifikasi tidak ditemukan.`
                : "Jenis sertifikasi tidak ditemukan."
            );
          }
          const duplicate = db.certificates.some(
            (c) =>
              !c.deleted_at &&
              c.certificate_type_id === item.typeId &&
              c.certificate_number.toLowerCase() ===
                item.certNumber.toLowerCase()
          );
          if (duplicate) {
            throw new Error(
              `Nomor sertifikat "${item.certNumber}" sudah terdaftar pada jenis ${cType.name}.`
            );
          }
          return { item, company, cType };
        });

        const now = new Date().toISOString();
        const records: Certificate[] = [];

        for (const { item, company } of resolved) {
          const certId = crypto.randomUUID();
          const record = syncCertificateStatus(db, {
            id: certId,
            company_id: item.companyId,
            certificate_type_id: item.typeId,
            register_no: item.registerNo,
            inspector_name: item.inspectorName,
            certificate_number: item.certNumber,
            object_description: item.objectDescription,
            keterangan: item.keterangan,
            location: item.location,
            issue_date: item.issueDate,
            valid_until: item.validUntil,
            next_inspection_date: item.nextInspectionDate,
            status: "AKTIF",
            renewed_from_id: item.renewedFromId,
            superseded_by_id: null,
            renewal_in_progress: false,
            revoked_at: null,
            revoked_reason: null,
            account_officer_id:
              item.accountOfficerId || company.account_officer_id || null,
            reminder_paused_until: null,
            pause_reason: null,
            source: "manual",
            created_at: now,
            updated_at: now,
            created_by: user.id,
            updated_by: user.id,
            version: 1,
            deleted_at: null,
          });

          db.certificates.unshift(record);
          records.push(record);

          // Supersede sertifikat lama jika ini perpanjangan
          if (item.renewedFromId) {
            const oldCert = db.certificates.find(
              (c) => c.id === item.renewedFromId && !c.deleted_at
            );
            if (oldCert) {
              const oldBefore = { ...oldCert };
              oldCert.superseded_by_id = record.id;
              oldCert.renewal_in_progress = false;
              oldCert.updated_at = now;
              oldCert.version += 1;
              syncCertificateStatus(db, oldCert);

              for (const rem of db.reminders) {
                if (rem.certificate_id === oldCert.id && rem.status === "ANTRI") {
                  rem.status = "DIBATALKAN";
                  rem.updated_at = now;
                }
              }
              for (const fu of db.followups) {
                if (
                  fu.certificate_id === oldCert.id &&
                  fu.stage !== "SELESAI" &&
                  fu.stage !== "BATAL"
                ) {
                  fu.stage = "SELESAI";
                  fu.updated_at = now;
                  fu.version += 1;
                }
              }
              appendAudit(
                db,
                user,
                "UPDATE",
                "certificates",
                oldCert.id,
                oldBefore,
                oldCert
              );
            }
          }

          planRemindersForCertificate(db, record.id);
          appendAudit(db, user, "INSERT", "certificates", record.id, null, record);
        }

        const primaryRecord = records[0];
        if (sharedOrderId && primaryRecord) {
          const ord = db.orders.find((o) => o.id === sharedOrderId);
          if (ord) {
            const prevStatus = ord.status;
            ord.resulting_certificate_id = primaryRecord.id;
            ord.status = "SELESAI";
            ord.completed_at = now;
            ord.updated_at = now;
            ord.version += 1;
            db.order_status_history.push({
              id: db.sequences.order_history++,
              order_id: ord.id,
              from_status: prevStatus,
              to_status: "SELESAI",
              note:
                records.length > 1
                  ? `${records.length} sertifikat diterbitkan (${records[0].certificate_number} s.d. ${records[records.length - 1].certificate_number}).`
                  : `Sertifikat ${primaryRecord.certificate_number} diterbitkan.`,
              visible_in_portal: true,
              changed_by: user.id,
              changed_at: now,
            });
            for (const doc of db.certificate_documents) {
              if (
                !doc.deleted_at &&
                !doc.certificate_id &&
                (doc.order_id === ord.id ||
                  doc.submission_id === ord.submission_id)
              ) {
                doc.certificate_id = primaryRecord.id;
              }
            }
          }
        }

        // Notifikasi ke Portal Perusahaan per perusahaan
        const byCompany = new Map<string, typeof resolved>();
        resolved.forEach((entry, idx) => {
          const rec = records[idx];
          const list = byCompany.get(rec.company_id) ?? [];
          list.push(entry);
          byCompany.set(rec.company_id, list);
        });

        for (const [compId, group] of byCompany.entries()) {
          if (group.length === 1) {
            const onlyIdx = resolved.indexOf(group[0]);
            const onlyRec = records[onlyIdx];
            notifyPortalCompany(
              db,
              compId,
              "SERTIFIKAT",
              `Sertifikat Baru Terbit: ${onlyRec.certificate_number}`,
              `Sertifikat ${group[0].cType.name} (${onlyRec.certificate_number}) telah diterbitkan dan berlaku hingga ${onlyRec.valid_until}.`,
              `/sertifikat/${onlyRec.id}`,
              "certificates",
              onlyRec.id
            );
          } else {
            const firstNum = group[0].item.certNumber;
            const lastNum = group[group.length - 1].item.certNumber;
            notifyPortalCompany(
              db,
              compId,
              "SERTIFIKAT",
              `${group.length} Sertifikat Baru Terbit`,
              `${group.length} sertifikat (${firstNum} s.d. ${lastNum}) telah diterbitkan ke portal perusahaan.`,
              `/sertifikat`,
              "certificates",
              records[0].id
            );
          }
        }

        return records;
      },
      {
        entity: "certificates",
        action: "INSERT",
        summary:
          normalizedItems.length > 1
            ? `${normalizedItems.length} sertifikat baru (${normalizedItems[0].certNumber} s.d. ${normalizedItems[normalizedItems.length - 1].certNumber})`
            : `Sertifikat baru: ${normalizedItems[0].certNumber}`,
      }
    );

    return NextResponse.json(
      {
        certificate: created[0],
        certificates: created,
        count: created.length,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan sertifikat." },
      { status: 400 }
    );
  }
}
