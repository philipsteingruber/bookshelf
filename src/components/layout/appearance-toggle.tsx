"use client"; // Required since we use hooks
import { useSyncExternalStore } from "react";

import { MotionConfig, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react"; // Or any other icons
import { useTheme } from "next-themes";

import { Button } from "../ui/button";

// Whether we are past hydration never changes once true, so there is nothing to subscribe to.
const subscribeToNothing = (): (() => void) => () => {};

const AppearanceToggle = (): React.ReactElement | null => {
  // next-themes manages Appearance (light/dark/system). resolvedTheme is the
  // Appearance actually shown; it follows the system until the reader picks one.
  const { resolvedTheme: appearance, setTheme: setAppearance } = useTheme();
  // The server cannot know the Appearance, so render nothing until hydration is done: the server snapshot (false) is
  // used for the server render and hydration, the client snapshot (true) afterwards. No effect or extra state needed.
  const mounted = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  if (!mounted) {
    return null; // Or a loading skeleton
  }
  return (
    <Button
      onClick={() => setAppearance(appearance === "dark" ? "light" : "dark")}
      aria-label="Toggle Appearance"
      className="cursor-pointer"
    >
      <MotionConfig reducedMotion="user">
        <motion.div
          key={appearance}
          initial={{ opacity: 0, rotate: -30 }}
          animate={{ opacity: 1, rotate: 0 }}
          transition={{ duration: 0.2 }}
        >
          {appearance === "dark" ? <Sun size={20} /> : <Moon size={20} />}
        </motion.div>
      </MotionConfig>
    </Button>
  );
};

export default AppearanceToggle;
