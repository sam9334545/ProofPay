import { ConsoleRoom } from "./console-room";
import { FeaturesRoomA, FeaturesRoomB, FeaturesRoomC } from "./feature-rooms";
import { FaqRoom } from "./finale-rooms";
import { ProblemRoom, StatsRoom } from "./problem-rooms";

/*
 * Scroll sections reuse the room content as `data-block`s. The stage moves the
 * whole section at the speed of the scroll and, block by block, brings each one
 * out of the distance as it rises into view. The generous vertical padding is
 * deliberate: it's the scroll distance between one block and the next.
 */

export function ProblemScroll() {
  return (
    <div className="space-y-[7vh] pt-[2vh] pb-[6vh]">
      <div data-block>
        <ProblemRoom />
      </div>
      <div data-block>
        <StatsRoom />
      </div>
    </div>
  );
}

export function ConsoleScroll() {
  return (
    <div className="py-[6vh]">
      <div data-block>
        <ConsoleRoom />
      </div>
    </div>
  );
}

export function FeaturesScroll() {
  return (
    <div className="space-y-[7vh] pt-[3vh] pb-[6vh]">
      <div data-block>
        <FeaturesRoomA />
      </div>
      <div data-block>
        <FeaturesRoomB />
      </div>
      <div data-block>
        <FeaturesRoomC />
      </div>
    </div>
  );
}

export function FaqScroll() {
  return (
    <div className="py-[6vh]">
      <div data-block>
        <FaqRoom />
      </div>
    </div>
  );
}
