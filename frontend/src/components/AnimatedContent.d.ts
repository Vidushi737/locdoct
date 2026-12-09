import type { CSSProperties, ReactElement, ReactNode } from "react";

type AnimatedContentDirection = "vertical" | "horizontal";
type AnimatedContentWipe = "none" | "up" | "down" | "left" | "right" | "center";
type AnimatedContentStaggerFrom = "start" | "end" | "center" | "edges" | "random";
type AnimatedContentTrigger = "scroll" | "mount";

export interface AnimatedContentProps {
  children: ReactNode;
  container?: string | HTMLElement | null;
  distance?: number;
  direction?: AnimatedContentDirection;
  reverse?: boolean;
  duration?: number;
  ease?: string;
  initialOpacity?: number;
  animateOpacity?: boolean;
  scale?: number;
  blur?: number;
  rotate?: number;
  tilt?: number;
  wipe?: AnimatedContentWipe;
  threshold?: number;
  delay?: number;
  stagger?: number;
  staggerFrom?: AnimatedContentStaggerFrom;
  trigger?: AnimatedContentTrigger;
  once?: boolean;
  scrub?: boolean | number;
  disappearAfter?: number;
  disappearDuration?: number;
  disappearEase?: string;
  onStart?: () => void;
  onComplete?: () => void;
  onDisappearanceComplete?: () => void;
  className?: string;
  style?: CSSProperties;
}

declare function AnimatedContent(props: AnimatedContentProps): ReactElement;

export default AnimatedContent;
