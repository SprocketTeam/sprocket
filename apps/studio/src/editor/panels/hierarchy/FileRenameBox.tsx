import { assetNameProblem } from "../../../project/assets.ts";
import { folderNameProblem, type FileRow } from "../../../project/folders.ts";
import { sceneNameProblem, scriptNameProblem } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { styleNameProblem } from "../../../project/styles.ts";
import { RenameInput } from "../fileParts.tsx";

export function FileRenameBox({
  row,
  onFinish,
}: {
  row: FileRow;
  onFinish: (name: string | null, rename: (name: string) => void) => void;
}) {
  const done = (rename: (name: string) => void) => (name: string | null) => onFinish(name, rename);
  const { project } = store.state;
  switch (row.kind) {
    case "folder":
      return (
        <RenameInput
          name={row.folder.name}
          problem={(n) => folderNameProblem(project, row.id, row.folder.parent, n)}
          onDone={done((n) => store.renameFolder(row.id, n))}
        />
      );
    case "scene":
      return (
        <RenameInput
          name={row.scene.name}
          problem={(n) => sceneNameProblem(project, row.id, n)}
          onDone={done((n) => store.renameScene(row.id, n))}
        />
      );
    case "file":
      return (
        <RenameInput
          name={row.file.name}
          problem={(n) => scriptNameProblem(project, row.id, n)}
          onDone={done((n) => store.renameScript(row.id, n))}
        />
      );
    case "style":
      return (
        <RenameInput
          name={row.style.name}
          problem={(n) => styleNameProblem(project, row.id, n)}
          onDone={done((n) => store.renameStyle(row.id, n))}
        />
      );
    case "image":
    case "sound":
    case "font":
      return (
        <RenameInput
          name={row.asset.name}
          problem={(n) => assetNameProblem(project, row.id, n)}
          onDone={done((n) => store.renameAsset(row.id, n))}
        />
      );
    default:
      return null;
  }
}
