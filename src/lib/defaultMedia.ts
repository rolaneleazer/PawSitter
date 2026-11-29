// Client-only bundled image registry (never import from server.ts)
import heroPetCaregiver from "../assets/images/hero_pet_caregiver_1795913652557.jpg";
import servicesPetBoarding from "../assets/images/services_pet_boarding_1795913652990.jpg";
import aboutPetSafety from "../assets/images/about_pet_safety_1795913653459.jpg";
import avatarPetParentOne from "../assets/images/avatar_pet_parent_one_1795913652915.jpg";
import avatarPetParentTwo from "../assets/images/avatar_pet_parent_two_1795913653252.jpg";
import avatarPetParentThree from "../assets/images/avatar_pet_parent_three_1795913654050.jpg";

export const DEFAULT_MEDIA = {
  heroPetCaregiver,
  servicesPetBoarding,
  aboutPetSafety,
  avatarPetParentOne,
  avatarPetParentTwo,
  avatarPetParentThree,
};

export const MEDIA_LIBRARY_PRESETS = [
  {
    id: "hero",
    label: "Caregiver & Pets Living Room",
    url: heroPetCaregiver,
  },
  {
    id: "services",
    label: "Corgi Home Boarding Play",
    url: servicesPetBoarding,
  },
  {
    id: "about",
    label: "Neighborhood Porch Handover",
    url: aboutPetSafety,
  },
  {
    id: "avatar1",
    label: "Pet Parent & Pomeranian",
    url: avatarPetParentOne,
  },
  {
    id: "avatar2",
    label: "Pet Parent & Golden Retriever",
    url: avatarPetParentTwo,
  },
  {
    id: "avatar3",
    label: "Pet Parent & British Shorthair",
    url: avatarPetParentThree,
  },
];
