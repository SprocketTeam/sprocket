import { Dialog, DialogContent } from "@sprocket/ui/chrome/dialog";
import { PortalContainer } from "@sprocket/ui/lib/portal";
import { useKept } from "../../ui/useKept.ts";
import { QUESTION_BOX } from "./questionBox.ts";
import { QuestionBody } from "./QuestionBody.tsx";
import { blockQuestions, type QuestionPlace } from "./questions.ts";

// Half the room the box takes when it's in the middle, with a text box and some space around it.
const HALF = { width: 212, height: 130 };

/** The middle of the window, or just under or over the block when that would cover it. */
function topFor({ container, block }: QuestionPlace) {
  const { innerWidth, innerHeight } = container.ownerDocument.defaultView ?? window;
  const middle = innerHeight / 2;
  const covers =
    block.right > innerWidth / 2 - HALF.width &&
    block.left < innerWidth / 2 + HALF.width &&
    block.bottom + 40 > middle - HALF.height &&
    block.top < middle + HALF.height;
  if (!covers) return middle;
  // Past the note under the block.
  const under = block.bottom + 48 + HALF.height;
  return under + HALF.height < innerHeight ? under : block.top - 16 - HALF.height;
}

/**
 * The question of a `confirm` or `ask` block clicked on the canvas while the app is behind another
 * tab. The studio stays usable behind it, because clicking the block again cancels.
 */
export function BlockQuestionDialog() {
  const [question] = blockQuestions.useValue();
  const place = useKept(question);
  return (
    <PortalContainer.Provider value={place?.container}>
      <Dialog
        open={!!question}
        modal={false}
        closeOnOutsidePress={false}
        onOpenChange={(open) => !open && question?.answer()}
      >
        <DialogContent
          overlay={false}
          showCloseButton={false}
          aria-label={place?.text}
          className={QUESTION_BOX}
          style={{ top: place && topFor(place) }}
        >
          {question && <QuestionBody key={question.id} question={question} />}
        </DialogContent>
      </Dialog>
    </PortalContainer.Provider>
  );
}
