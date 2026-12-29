import type { ExternalToolId } from "@common/tools/externalTools";
import { LZ80N_TOOL } from "@main/lz80n-integration/lz80n-integration-service";
import { SJASMPLUS_TOOL } from "@main/sjasmp-integration/sjasmplus-integration-service";
import type { ExternalToolSpec } from "./external-tool-service";

/** How each external tool is found, downloaded and tested. */
export const EXTERNAL_TOOL_SPECS: Record<ExternalToolId, ExternalToolSpec> = {
  sjasmplus: SJASMPLUS_TOOL,
  lz80n: LZ80N_TOOL
};
