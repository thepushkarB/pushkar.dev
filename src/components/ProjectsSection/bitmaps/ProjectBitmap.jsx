/*
┌─────────────────────────────────────────────────────────────────────────┐
│                          PROJECT BITMAP                                 │
│                                                                         │
│  Smart Dispatcher component for Project Card bitmap animations.         │
│  Routes each project ID to its custom procedural demoscene canvas.      │
└─────────────────────────────────────────────────────────────────────────┘
*/

import OverwatcherEye from "./OverwatcherEye";
import TicketTamerCanvas from "./TicketTamerCanvas";
import ProhireyCanvas from "./ProhireyCanvas";
import CollaboratorCanvas from "./CollaboratorCanvas";
import RayibCanvas from "./RayibCanvas";

export default function ProjectBitmap({ projectId, accent, isHovered }) {
  switch (projectId) {
    case "overwatcher":
      return <OverwatcherEye isHovered={isHovered} />;

    case "ticket-tamer":
      return <TicketTamerCanvas isHovered={isHovered} />;

    case "prohirey":
      return <ProhireyCanvas isHovered={isHovered} />;

    case "collaborator":
      return <CollaboratorCanvas isHovered={isHovered} />;

    case "rayib":
      return <RayibCanvas isHovered={isHovered} />;

    // Upcoming project cards:
    // case "catalogue":
    //   return <CatalogueCanvas isHovered={isHovered} />;

    default:
      return null;
  }
}
