import {Text as NativeText,type TextProps} from "react-native";
import {translateUiText,useLanguage} from "@/lib/i18n";

export function TranslatedText({children,...props}:TextProps){
 const {language}=useLanguage();
 return <NativeText {...props}>{translateUiText(children,language)}</NativeText>;
}
