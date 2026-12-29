"use client";

import { useEffect, useRef, useState } from "react";
import { readScan } from "@/lib/registration";
import type { Team } from "@/lib/tournament";

/** Enough detail for a dense code, without asking an old phone to search a huge picture. */
const LONGEST_SIDE = 960;
const PAUSE_MS = 100;

/** Opens the camera inside the page, so the referee needs no other app to check captains in. */
export function ScanCode({
  tournamentId,
  label,
  onTeam,
}: {
  tournamentId: number;
  label: string;
  onTeam(team: Team): void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [problem, setProblem] = useState("");

  function stop(reason = "") {
    setIsOpen(false);
    setProblem(reason);
  }

  return (
    <div className="grid w-full justify-items-start gap-3">
      {isOpen ? (
        <>
          <Camera
            onText={(text) => {
              const { team, problem } = readScan(text, tournamentId);
              if (!team) return setProblem(problem);
              stop();
              onTeam(team);
            }}
            onProblem={stop}
          />
          <p>Point the camera at the code on the captain’s phone.</p>
          <button type="button" className="button" onClick={() => stop()}>
            Stop scanning
          </button>
        </>
      ) : (
        <button
          type="button"
          className="button button-main"
          onClick={() => {
            setProblem("");
            setIsOpen(true);
          }}
        >
          {label}
        </button>
      )}
      <p role="status" className="field-error empty:hidden">
        {problem}
      </p>
    </div>
  );
}

function Camera({ onText, onProblem }: { onText(text: string): void; onProblem(reason: string): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ onText, onProblem });
  useEffect(() => {
    callbacks.current = { onText, onProblem };
  });

  useEffect(() => {
    let isOn = true;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true })!;

    async function start() {
      const [{ decodeQR }, camera] = await Promise.all([import("qr/decode.js"), openCamera()]);
      stream = camera;
      const player = video.current;
      if (!isOn || !player) return stopCamera(stream);
      player.srcObject = stream;
      await player.play();

      /** Most pictures have no readable code in them, and the library throws for those. */
      function codeIn(picture: ImageData): string | undefined {
        try {
          return decodeQR(picture);
        } catch {
          return undefined;
        }
      }

      function look() {
        if (!isOn || !player) return;
        const scale = Math.min(1, LONGEST_SIDE / Math.max(player.videoWidth, player.videoHeight));
        const width = Math.round(player.videoWidth * scale);
        const height = Math.round(player.videoHeight * scale);
        if (width && height) {
          canvas.width = width;
          canvas.height = height;
          context.drawImage(player, 0, 0, width, height);
          const text = codeIn(context.getImageData(0, 0, width, height));
          if (text !== undefined) callbacks.current.onText(text);
        }
        timer = setTimeout(look, PAUSE_MS);
      }
      look();
    }

    start().catch((error: Error) => {
      stopCamera(stream);
      if (isOn) callbacks.current.onProblem(explainCamera(error));
    });
    return () => {
      isOn = false;
      clearTimeout(timer);
      stopCamera(stream);
    };
  }, []);

  return (
    <video
      ref={video}
      muted
      playsInline
      aria-label="What the camera sees"
      className="bg-text aspect-square w-full max-w-[34rem] object-cover"
    />
  );
}

async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices) throw new DOMException("", "NotSupportedError");
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 1280 } },
  });
}

function stopCamera(stream: MediaStream | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

function explainCamera({ name }: Error): string {
  const instead = "You can scan the code with your phone’s own camera app instead.";
  if (name === "NotAllowedError") {
    return `This site isn’t allowed to use the camera. Allow it in your browser’s settings and try again. ${instead}`;
  }
  if (name === "NotFoundError") return `No camera was found. ${instead}`;
  if (name === "NotSupportedError") return `This browser can’t open the camera here. ${instead}`;
  return `The camera didn’t start. Close anything else that’s using it and try again. ${instead}`;
}
