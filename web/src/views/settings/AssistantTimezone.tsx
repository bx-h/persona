import { useId, useMemo, useRef, useState } from "react";
import { t } from "../../i18n";
import { credentialOwner, type api } from "../../lib/api";
import { shownManager } from "../../lib/manager-choice";
import { getState, patchAssistant } from "../../lib/store";
import type { AssistantInfo } from "../../lib/types";
import { browserTimeZone } from "../../lib/user-timezone";
import { SearchableSelect } from "../../ui/SearchableSelect";
import { Row, RowFailed } from "./SettingsParts";
import zones from "./iana-zones.json";

type Profile = Pick<AssistantInfo, "manager" | "timezone" | "timezone_picked">;
type Choice = Required<Omit<Profile, "manager">>;

function zoneLabel(timeZone: string, now: Date) {
  try {
    const offset = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(now).find(part => part.type === "timeZoneName")?.value;
    if (offset) return `${timeZone} (UTC${offset.slice(3) || "+00:00"})`;
  } catch {
    // A newer hub may recognize a zone before this browser can format its offset.
  }
  return timeZone;
}

export function AssistantTimezone({ manager, profile, scopedApi, onSaved }: {
  manager: string;
  profile: Profile;
  scopedApi: typeof api;
  onSaved: (choice: Choice) => void;
}) {
  const id = useId();
  const owner = credentialOwner();
  const [pending, setPending] = useState<Choice>();
  const [failed, setFailed] = useState<Choice>();
  const tail = useRef(Promise.resolve());
  const current = pending ?? profile;
  const zone = current.timezone || browserTimeZone();
  const extraZone = zones.includes(zone) ? undefined : zone;
  const options = useMemo(() => {
    // Go's lib/time/zoneinfo.zip includes links and Etc zones omitted by supportedValuesOf.
    const names = new Set([...zones, ...(Intl.supportedValuesOf?.("timeZone") ?? [])]);
    if (extraZone) names.add(extraZone);
    const now = new Date();
    return [...names].sort().map(value => ({ value, label: zoneLabel(value, now) }));
  }, [extraZone]);

  function save(choice: Choice) {
    setPending(choice);
    setFailed(undefined);
    // Serialize PUTs so an earlier request can never overwrite a later choice on the hub.
    const write = tail.current.then(async () => {
      if (owner !== credentialOwner()) return;
      try {
        const saved = await scopedApi<Profile>("/assistant", { method: "PUT", json: choice });
        if (owner !== credentialOwner()) return;
        if (saved.manager !== manager || saved.timezone !== choice.timezone || saved.timezone_picked !== choice.timezone_picked) {
          throw new Error("Unconfirmed time zone");
        }
        onSaved(choice);
        const active = getState().assistant;
        if (active && (active.manager || shownManager()) === manager) patchAssistant(choice);
      } catch {
        if (write === tail.current && owner === credentialOwner()) setFailed(choice);
      } finally {
        if (write === tail.current) setPending(undefined);
      }
    });
    tail.current = write;
  }

  const device = current.timezone_picked ? undefined : zoneLabel(browserTimeZone(), new Date());
  return <>
    <Row anchor="assistant-timezone" label={<label htmlFor={id}>{t("settings-assistantsettings.timezone")}</label>}
      hint={<>{device && <div>{device}</div>}{t("settings-assistantsettings.timezone_hint")}</>} wrapHint stackOnNarrow>
      <div className="w-full sm:w-64" aria-busy={!!pending}>
        <SearchableSelect id={id} title={t("settings-assistantsettings.timezone")} options={options}
          className="pointer-coarse:min-h-11"
          value={current.timezone_picked ? zone : undefined}
          placeholder={t("settings-assistantsettings.timezone_follow")}
          onChange={value => save({ timezone: value ?? browserTimeZone(), timezone_picked: value !== undefined })} />
      </div>
    </Row>
    {failed && <RowFailed text={t("settings-assistantsettings.timezone_failed")}
      retry={t("settings-assistantsettings.retry")} onRetry={() => save(failed)} />}
  </>;
}
