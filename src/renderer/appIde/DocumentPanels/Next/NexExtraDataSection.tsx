import { useT } from "@common/i18n/useT";
import { Fact, Facts, FactSection } from "@renderer/controls/data/FileFacts";
import { SmallIconButton } from "@renderer/controls/IconButton";
import { toHexa6 } from "../../services/ide-commands";
import type { NexFileContents } from "./nexFileLoader";

type Props = {
  extraData: NexFileContents["extraData"];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Opens the bytes in a memory dump */
  onOpen: () => void;
};

/** What a .nex file holds after its last bank: where it starts and how long it is. Nothing without any. */
export const NexExtraDataSection = ({ extraData, expanded, onExpandedChange, onOpen }: Props) => {
  const t = useT();
  if (!extraData) return null;
  const { offset, data } = extraData;
  return (
    <FactSection
      title={t("panels.next.nex.extraData")}
      actions={
        <SmallIconButton
          iconName='square-arrow-out-up-right'
          fill='--color-command-icon'
          title={t("panels.next.nex.openExtraData")}
          clicked={onOpen}
        />
      }
      expanded={expanded}
      onExpandedChange={onExpandedChange}
    >
      <Facts labelWidth="22ch">
        <Fact label={t("panels.next.nex.extraDataOffset")} tone="state">
          {`$${toHexa6(offset)} (${offset.toString(10)})`}
        </Fact>
        <Fact label={t("panels.next.nex.extraDataSize")} tone="state">
          {t("panels.next.nex.extraDataBytes", { count: data.length })}
        </Fact>
      </Facts>
    </FactSection>
  );
};
