export const earliestPossibleShootingDay = (deadline) =>{ //const ONE_DAY = 1000*60*60*24;
    const d = new Date(deadline);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + 1);
    return d;
};

//UTC is for universal

export const getAgeFromBirthDate = (birth_date) => {
    const now = new Date();
    let age = now.getUTCFullYear() - birth_date.getUTCFullYear();
    const had_birthday_already = ((now.getUTCMonth > birth_date.getUTCMonth) || ((now.getUTCMonth()==birth_date.getUTCMonth()) && (now.getUTCDay() >= birth_date.getUTCDay())));

    return had_birthday_already ? age : (age-1);
};
