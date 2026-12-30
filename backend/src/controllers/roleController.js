import {RoleType, Gender, AdditionalSkills} from "@prisma/client";

/*
TALEnt

POST /roles/:id/interest
*/

const validateRole = (r) => { //Upon creation - used in castingController.js

    if (typeof r?.name !== "string" || !r.name.trim() ||
    typeof r.description !== "string" || !r.description.trim()){
        return "Rola musi posiadać niepustą nazwę i opis";
    };

    if (!Object.values(RoleType).includes(r.type)) {
        return "Nieprawidłowy typ roli";
    };

    if (r.gender !== undefined && !Object.values(Gender).includes(r.gender)) {
        return "Nieprawidłowa płeć roli";
    };

    if (r.additionalSkillsWanted !== undefined &&
    (!Array.isArray(r.additionalSkillsWanted) ||
     !r.additionalSkillsWanted.every((s) => Object.values(AdditionalSkills).includes(s)))) {
    return `Nieprawidłowe dodatkowe umiejętności w roli "${r.name}"`;
    }; 

    if (!Number.isInteger(r.feeInZl) || r.feeInZl < 0 || r.feeInZl > 1000000){
        return "Stawka za rolę musi być liczbą całkowitą pomiędzy 0zł a 1000000zł";
    };

    // Verify all roles have shooting days
    if (!Array.isArray(r.shootingDays) || r.shootingDays.length === 0){
        return "Każda rola musi mieć przypisany przynajmniej jeden dzień zdjęciowy";
    };

    //Verify selftape required field
    if (r.requiresSelfTape !== undefined && typeof r.requiresSelfTape !== "boolean"){
        return "Pole requiresSelfTape musi mieć wartość true lub false";
    };

    // Verify ageFrom <= age To
    if (!Number.isInteger(r.ageFrom) || !Number.isInteger(r.ageTo)){
        return "Minimalny oraz maksymalny wiek talentu muszą być wartościami liczbowymi";
    };

    if ((r.ageFrom < 0 || r.ageFrom > 100) || (r.ageTo < 0 || r.ageTo > 100) || (r.ageFrom > r.ageTo)){
        return "Minimalny oraz maksymalny wiek talentu musi mieścić się w przedziale od 0 do 100. Maksymalny wiek talentu nie może być mniejszy od minimalnego.";
    };

    return null;
};

export {validateRole};

/*
model CastingRole {
  id String @id @default(uuid())
  castingId String
  casting Casting @relation(fields: [castingId], references: [id], onDelete: Cascade)
  type RoleType
  name String
  gender Gender?
  ageFrom Int
  ageTo Int
  additionalSkillsWanted AdditionalSkills[] @default([])
  description String
  feeInZl Int
  shootingDays DateTime[] @db.Date @default([])
  sceneDescription String?
  applications Application[] 
  
  createdAt DateTime @default(now())

  @@index([castingId])
}
*/
