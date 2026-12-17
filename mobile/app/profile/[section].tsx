import {useLocalSearchParams} from "expo-router";
import type {ComponentType} from "react";
import {Heading,Muted} from "@/components/UI";
import {Screen} from "@/components/Screen";
import {
  AddMoneySection,DeveloperSection,InviteFriendsSection,MyMatchesSection,NotificationsSection,PlayerCareerSection,PlayerProfileSection,TransactionHistorySection,WithdrawSection,SupportSection,
  ResultsSection,RulesSection,TopPlayersSection
} from "@/components/ProfileSections";

const sections:Record<string,ComponentType>={
  "my-profile":PlayerProfileSection,
  "add-money":AddMoneySection,
  withdraw:WithdrawSection,
  "transaction-history":TransactionHistorySection,
  "invite-friends":InviteFriendsSection,
  "my-match":MyMatchesSection,
  "player-career":PlayerCareerSection,
  results:ResultsSection,
  "top-players":TopPlayersSection,
  rules:RulesSection,
  developer:DeveloperSection,
  notifications:NotificationsSection,
  support:SupportSection
};
export default function ProfileSection(){
  const {section}=useLocalSearchParams<{section:string}>();
  const Component=sections[section??""];
  if(!Component)return <Screen><Muted>PLAYER PROFILE</Muted><Heading>Section not found</Heading></Screen>;
  return <Component/>;
}
