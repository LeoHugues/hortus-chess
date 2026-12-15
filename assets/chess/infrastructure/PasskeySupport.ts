/**
 * Whether a passkey can be made in this browser. The browsers built into the messaging apps (Messenger,
 * Instagram…) and the Android app's web view cannot: some lack the API, others have it and fail.
 */
export function canMakePasskey(userAgent: string, hasApi: boolean): boolean {
    return hasApi && !/\b(FBAN|FBAV|FB_IAB|Instagram|Messenger|Snapchat|BytedanceWebview|musical_ly|Line\/)|; wv\)|Hotwire Native/i.test(userAgent);
}
