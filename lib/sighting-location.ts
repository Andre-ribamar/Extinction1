export const meetingLocationMaxLength = 200;

export function legacyLocation(city?: string, state?: string) {
    return [city?.trim(), state?.trim()].filter(Boolean).join(', ');
}
