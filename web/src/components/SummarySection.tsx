import { OWNER_ID, sectionForField, type Draft, type Issue, type Preview } from "../lib/draft";
import { formatBaht } from "../lib/money";
import { Section } from "./Section";

interface Props {
  draft: Draft;
  preview: Preview | null;
  previewError: string | null;
}

function jumpTo(sectionId: string) {
  document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function IssueList({ issues, blocking }: { issues: Issue[]; blocking: boolean }) {
  return (
    <ul
      className="issues"
      role={blocking ? "alert" : "status"}
      aria-label={blocking ? "ข้อที่ต้องแก้ก่อน" : "คำเตือน ยังผ่านได้"}
    >
      {issues.map((issue) => (
        <li key={`${issue.field}-${issue.message}`}>
          <span>{issue.message}</span>{" "}
          {blocking ? (
            <button
              type="button"
              className="link-button"
              onClick={() => jumpTo(sectionForField(issue.field))}
            >
              ไปที่ช่อง
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// หัวข้อ 6: ยอดรายคนและที่มา (US-07 AC4, US-08)
// ยอดทั้งหมดมาจากหลังบ้าน หน้าจอแค่แสดงและตรวจว่ารวมตรงกับยอดที่ใช้หาร (targetSatang)
// - ข้อที่ห้ามผ่าน (blocking) กับคำเตือนแยกกันชัดเจน
// - ยอดรายคนแสดงเมื่อ canSplit เป็นจริงเท่านั้น
// - เศษจากการปัดของเจ้าของแสดงเฉพาะตอนผลผ่านทั้งหมด
export function SummarySection({ draft, preview, previewError }: Props) {
  if (previewError) {
    return (
      <Section id="sec-summary" step={6} title="ยอดแต่ละคนและที่มา">
        <p className="error" role="alert">คำนวณยอดไม่ได้: {previewError}</p>
      </Section>
    );
  }
  if (!preview) {
    return (
      <Section id="sec-summary" step={6} title="ยอดแต่ละคนและที่มา">
        <p className="empty">กำลังคำนวณยอด…</p>
      </Section>
    );
  }

  const nameOf = (memberId: string) => draft.members.find((m) => m.id === memberId)?.name ?? "(ไม่ทราบชื่อ)";
  const blocking = preview.issues.filter((i) => i.blocking !== false);
  const warnings = preview.issues.filter((i) => i.blocking === false);
  const target = preview.targetSatang ?? null;
  const shownTotal = target ?? preview.calculatedSatang;
  const sum = preview.shares.reduce((acc, s) => acc + s.amountSatang, 0);
  const sumMatches = target !== null && preview.shares.length > 0 && sum === target;
  const passes = preview.canSplit && blocking.length === 0 && sumMatches;
  const surplus = passes ? (preview.ownerSurplusSatang ?? 0) : 0;

  return (
    <Section id="sec-summary" step={6} title="ยอดแต่ละคนและที่มา">
      <dl className="totals">
        <div>
          <dt>ยอดคำนวณได้</dt>
          <dd>{formatBaht(preview.calculatedSatang)} บาท</dd>
        </div>
        {target !== null && target !== preview.calculatedSatang ? (
          <div>
            <dt>ยอดที่ใช้หาร (ปัดตามใบเสร็จ)</dt>
            <dd>{formatBaht(target)} บาท</dd>
          </div>
        ) : null}
        {preview.differenceSatang !== null ? (
          <div>
            <dt>ต่างจากยอดบนใบเสร็จ</dt>
            <dd className={preview.differenceSatang === 0 ? "ok" : "bad"}>
              {preview.differenceSatang > 0 ? "+" : ""}
              {formatBaht(preview.differenceSatang)} บาท
            </dd>
          </div>
        ) : null}
      </dl>

      {blocking.length > 0 ? (
        <>
          <p className="error">ต้องแก้ก่อนจึงหารได้</p>
          <IssueList issues={blocking} blocking />
        </>
      ) : null}

      {warnings.length > 0 ? (
        <>
          <p className="hint">คำเตือน (ยังหารได้ แต่ควรตรวจ)</p>
          <IssueList issues={warnings} blocking={false} />
        </>
      ) : null}

      {!preview.canSplit ? (
        <p className="hint">
          ยังไม่แสดงยอดรายคน ต้องกดยืนยันรายการที่ผ่านการตรวจก่อน (และยืนยันใหม่ทุกครั้งที่แก้ยอด)
        </p>
      ) : (
        <ul className="share-list">
          {preview.shares.map((share) => {
            const isOwner = share.memberId === OWNER_ID;
            // เจ้าของที่ได้เศษจากการปัด ยอดรายคนติดลบเท่ากับเศษ จึงไม่ใช่ข้อผิดพลาด (ตามแผน ข้อ 2)
            const roundingGain = passes && isOwner && surplus > 0 && share.amountSatang === -surplus;
            const negative = share.amountSatang < 0 && !roundingGain;
            return (
              <li key={share.memberId} className={negative ? "share bad" : "share"}>
                <details>
                  <summary>
                    <span className="share-name">
                      {nameOf(share.memberId)}
                      {isOwner ? " (เจ้าของ)" : ""}
                    </span>
                    <span className="share-amount">
                      {roundingGain ? `ได้เกิน ${formatBaht(surplus)} บาท` : `${formatBaht(share.amountSatang)} บาท`}
                    </span>
                  </summary>
                  {negative ? (
                    <p className="error">
                      ยอดติดลบก่อนปัดเศษ เพราะส่วนลดหรือค่าลบในส่วนนี้มากกว่าค่าอาหารที่กิน
                      ต้องแก้ก่อนยืนยัน
                    </p>
                  ) : null}
                  <ul className="lines">
                    {share.lines.map((line, i) => (
                      <li key={`${line.label}-${i}`}>
                        <span>{line.label}</span>
                        <span>{formatBaht(line.amountSatang)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {surplus > 0 ? (
        <p className="hint">
          เจ้าของได้เกิน {formatBaht(surplus)} บาทจากการปัด (เศษจากการปัดเท่านั้น ไม่ได้เรียกเก็บเพิ่ม)
        </p>
      ) : null}

      {preview.canSplit && !sumMatches ? (
        <p className="error" role="alert">ยอดรวมรายคนไม่ตรงกับยอดที่ใช้หาร ห้ามใช้ยอดนี้จนกว่าจะตรวจ</p>
      ) : null}
      {preview.canSplit && sumMatches && passes ? (
        <p className="compare ok">รวมทุกคนเท่ากับ {formatBaht(shownTotal)} บาท ตรงทุกสตางค์</p>
      ) : null}
      {preview.canSplit && sumMatches && !passes ? (
        <p className="hint">รวมรายคนตรงกันแล้ว แต่ยังหารไม่ได้ ต้องแก้ข้อที่แจ้งด้านบนก่อน</p>
      ) : null}
    </Section>
  );
}
