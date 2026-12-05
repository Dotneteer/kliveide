import { useEffect, useMemo } from "react";

import { useMainApi } from "@renderer/core/MainApi";
import { useSelector } from "@renderer/core/RendererProvider";

import { C64_LABEL_FILES_SETTING, labelFilePaths, setImportedLabelFiles } from "./importedLabels";

/**
 * Keeps the imported label files (`c64.labelFiles`, `importedLabels.ts`) in step with the open project: read when
 * the project loads or the list changes, followed by the main process for changes on disk.
 *
 * Renders nothing.
 */
export function ImportedLabelsHost() {
  const mainApi = useMainApi();
  const folder = useSelector((s) => (s.project?.isKliveProject ? s.project.folderPath : undefined));
  const setting = useSelector((s) =>
    C64_LABEL_FILES_SETTING.split(".").reduce<any>((node, key) => (node == null ? undefined : node[key]), s.projectSettings)
  );
  const key = JSON.stringify(folder ? labelFilePaths(setting, folder) : []);
  const fileIo = useMemo(
    () => ({
      read: (filePath: string) => mainApi.readTextFile(filePath),
      watch: (filePath: string) => void mainApi.watchLabelFile(filePath).catch(() => false),
      unwatch: (filePath: string) => void mainApi.unwatchLabelFile(filePath).catch(() => undefined)
    }),
    [mainApi]
  );

  useEffect(() => {
    void setImportedLabelFiles(JSON.parse(key), fileIo);
  }, [key, fileIo]);

  useEffect(() => () => void setImportedLabelFiles([], undefined), []);

  return null;
}
