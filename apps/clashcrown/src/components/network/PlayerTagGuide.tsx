import { CircleHelp } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger, buttonClassName } from "@statsconnect/site-ui";
import { publicAsset } from "@/lib/publicAsset";

/**
 * "Where is my player tag?" opens a dialog with the in-game walkthrough GIF.
 * The GIF always animates: the motion is the instruction.
 */
export function PlayerTagGuide() {
  return (
    <Dialog>
      <DialogTrigger className={buttonClassName({ variant: "ghost", size: "sm" })}>
        <span className="sc-btn__icon" aria-hidden="true"><CircleHelp /></span>
        Where is my player tag?
      </DialogTrigger>
      <DialogContent
        title="Find your player tag"
        description={<>Tap your name at the top of the main screen to open your profile, then tap the tag under your name to copy it. Tags start with <strong>#</strong>.</>}
      >
        <img
          className="cr-tag-guide"
          src={publicAsset("/images/animated/hashtag.gif")}
          alt="Opening a Clash Royale profile from the main screen and copying the player tag shown under the name"
          width={720}
          height={720}
        />
      </DialogContent>
    </Dialog>
  );
}
