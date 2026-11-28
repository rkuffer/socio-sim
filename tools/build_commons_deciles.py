import json, copy
D='/home/claude/socio-sim/models/'
base=json.load(open(D+'commons.json'))
m=copy.deepcopy(base)
m["name"]="commons-deciles"
m["title"]="Communs, par tranches de revenu"
m["description"]="Le crédit d'impôt pour les communs, vu tranche de revenu par tranche de revenu : qui le reçoit, qui le finance, et ce que change le fait de le rendre remboursable."
m["dimensions"]={"income":{"label":"Tranche de revenu","labels":[f"D{i}" for i in range(1,11)],"weights":[0.1]*10}}
m["guide"]=[
 "C'est le modèle du crédit d'impôt pour les communs, mais la population n'y est plus un adulte moyen : elle est découpée en dix tranches de revenu de même taille, de D1 (les 10 % les plus modestes) à D10 (les 10 % les plus aisés).",
 "Trois choses distinguent les tranches : ce que rapporte une heure de travail, le temps déjà donné aux communs, et l'impôt sur le revenu, qui est nul pour les trois premières tranches et monte ensuite. Les autres prélèvements (TVA, cotisations) pèsent au même taux sur tout le monde.",
 "La question nouvelle : un crédit d'impôt réduit l'impôt sur le revenu. Celui qui n'en paie pas n'a rien à réduire. Le levier « Crédit remboursable » décide si l'État verse quand même la différence. Sans cela, les tranches modestes donnent sans rien recevoir, et le modèle suppose qu'elles finissent par le savoir et ne répondent plus à l'incitation.",
 "Les nœuds dessinés en pile sont détaillés par tranche : leur valeur est une colonne de dix nombres, et leur formule s'applique à chaque tranche. Les fonctions mean(), top_share() ou gini() ramènent une colonne à un seul nombre, pour les comptes de l'État ou pour mesurer les inégalités.",
 "Les chiffres par tranche sont des ordres de grandeur plausibles pour la France, pas des données. Le modèle ignore la composition des ménages, les prestations sociales et le patrimoine."
]
m["units"]={"part du total":"une proportion du total, entre 0 et 1.","indice de Gini":"un indice d'inégalité : 0 si tout le monde a autant, proche de 1 si une seule tranche a tout.","rapport":"combien de fois une valeur en contient une autre."}

P=m["params"]; S=m["stocks"]; V=m["vars"]
P["wage"].update({"over":"income","values":[10,14,17,20,23,26,30,36,46,78],
  "doc":"Ce que produit, et donc ce que gagne, une heure de travail dans chaque tranche. La moyenne vaut 30 € comme dans le modèle d'origine, mais la tranche du haut gagne près de huit fois plus par heure que celle du bas."})
del P["wage"]["value"]
P["contrib_hours_0"].update({"over":"income","values":[4,4.5,5,5.5,6,6,6.5,7,7.5,8],
  "doc":"Le temps que chaque tranche donne déjà aux communs avant la réforme. Les enquêtes montrent en général un peu plus de bénévolat déclaré chez les ménages aisés et diplômés ; la moyenne reste de 6 heures par trimestre."})
del P["contrib_hours_0"]["value"]
del P["tax_rate"]
newp={
 "other_tax_rate":{"value":0.345,"min":0,"max":0.6,"unit":"part","status":"policy","label":"Autres prélèvements",
   "doc":"Tout ce que l'État prélève en dehors de l'impôt sur le revenu : TVA, cotisations sociales, taxes diverses. Le même taux s'applique ici à toutes les tranches. Le crédit d'impôt ne peut pas venir en déduction de ces prélèvements."},
 "income_tax_rate":{"over":"income","values":[0,0,0,0.01,0.03,0.05,0.07,0.10,0.14,0.22],"min":0,"max":0.5,"unit":"part","status":"policy","label":"Taux d'impôt sur le revenu",
   "doc":"La part de son revenu que chaque tranche paie en impôt sur le revenu. Les trois premières n'en paient pas, ce qui correspond à peu près à la situation française où une petite moitié des foyers n'est pas imposable. C'est sur cet impôt, et sur lui seul, que s'impute le crédit."},
 "refundable":{"value":0,"min":0,"max":1,"step":1,"unit":"0 ou 1","status":"policy","label":"Crédit remboursable",
   "doc":"À 0, le crédit ne peut que réduire l'impôt sur le revenu : qui n'en paie pas ne reçoit rien, et qui en paie peu ne reçoit que jusqu'à hauteur de son impôt. À 1, l'État verse la différence : chacun reçoit la totalité du crédit auquel ses dons ouvrent droit."},
 "tau_access":{"value":4,"min":1,"max":16,"step":1,"unit":"trim.","status":"hypothesis","label":"Temps pour savoir si le crédit profite",
   "doc":"Le temps qu'il faut à un ménage pour constater, sur sa feuille d'impôt, si le crédit lui rapporte vraiment quelque chose. À 4, il lui faut environ un an. Passé ce délai, ceux qui ne reçoivent rien cessent de répondre à l'incitation."},
}
# ordre : on insère les nouveaux paramètres à la place de tax_rate
P.update(newp)

S["motivation"].update({"over":"income",
  "doc":"L'envie de donner de son temps sans rien attendre en retour, suivie pour chaque tranche. Indice où 1 représente le niveau de départ. Elle n'est abîmée par le crédit que dans les tranches qui le touchent réellement."})
S["commons_stock"]["init"]="(hour_value * mean(contrib_hours_0) + gift_rate_0 * mean(wage) * work_hours_0) / depreciation"
S["commons_stock"]["delta"]="hour_value * mean(hours_contrib) + gifts_total - depreciation * commons_stock"
S["access"]={"unit":"part","status":"hypothesis","label":"Accès effectif au crédit","over":"income","better":"higher","init":"1","delta":"(access_target - access) / tau_access",
  "doc":"La part du crédit théorique que chaque tranche touche réellement, telle qu'elle a fini par le constater. À 1, elle reçoit tout. À 0, elle ne reçoit rien, parce qu'elle ne paie pas d'impôt sur le revenu et que le crédit n'est pas remboursable. C'est ce chiffre, et non le taux affiché, qui motive ou non à donner."}

def var(expr, label, doc, unit=None, status="accounting", over=None, better=None):
    v={"expr":expr,"status":status,"label":label,"doc":doc}
    if unit: v["unit"]=unit
    if over: v["over"]=over
    if better: v["better"]=better
    return v
keep=lambda k:V[k]
NV={}
NV["credit"]=keep("credit")
NV["net_wage"]=var("wage * (1 - other_tax_rate - income_tax_rate)","Salaire net horaire","Ce qu'il reste d'une heure de travail après tous les prélèvements, dans chaque tranche. Il sert de point de comparaison : la même récompense par heure donnée pèse beaucoup plus lourd pour qui gagne peu.","€/h",over="income")
NV["hours_intrinsic"]=var("contrib_hours_0 * motivation","Heures données par conviction",V["hours_intrinsic"]["doc"],"h/trim.","hypothesis","income","higher")
NV["hours_extrinsic"]=var("incentive_response * contrib_hours_0 * credit * access * hour_value / net_wage","Heures données pour le crédit","Les heures supplémentaires que le crédit fait apparaître dans chaque tranche. Elles dépendent de la récompense réellement touchée (le taux du crédit multiplié par l'accès effectif) comparée au salaire net. Une tranche modeste y est très sensible si elle touche le crédit, et pas du tout si elle n'y a pas accès.","h/trim.","hypothesis","income")
NV["hours_contrib"]=var("hours_intrinsic + hours_extrinsic","Heures données au commun",V["hours_contrib"]["doc"],"h/trim.",over="income",better="higher")
NV["hours_work"]=var("work_hours_0 - from_work_share * (hours_contrib - contrib_hours_0)","Heures travaillées",V["hours_work"]["doc"],"h/trim.","hypothesis","income")
NV["income"]=var("wage * hours_work","Revenu avant impôt","Ce que gagne un adulte de chaque tranche en un trimestre : son salaire horaire multiplié par ses heures de travail.","€/trim.","calibrated","income")
NV["output"]=var("mean(income)","Production","La richesse marchande produite en un trimestre, en moyenne par adulte : c'est la moyenne des revenus de toutes les tranches. C'est ici que le modèle passe du détail par tranche au total.","€/trim.","accounting",better="higher")
NV["income_share"]=var("income / output","Revenu relatif à la moyenne","Le revenu de chaque tranche comparé au revenu moyen. À 2, la tranche gagne le double de la moyenne. Il sert à répartir ce qui suit les revenus, comme l'épargne.","rapport",over="income")
NV["compliance"]=keep("compliance")
NV["income_tax"]=var("income_tax_rate * compliance * income","Impôt sur le revenu dû","L'impôt sur le revenu de chaque tranche, avant crédit. C'est le plafond de ce qu'un crédit non remboursable peut lui rapporter.","€/trim.",over="income")
NV["other_tax"]=var("other_tax_rate * compliance * income","Autres prélèvements payés","Ce que chaque tranche paie en TVA, cotisations et autres taxes.","€/trim.",over="income")
NV["tax"]=var("mean(income_tax + other_tax)","Impôt perçu","Ce que l'État encaisse en moyenne par adulte, toutes tranches et tous prélèvements confondus, avant de verser le crédit.","€/trim.")
NV["gifts"]=var("gift_rate_0 * income * (1 + gift_response * credit * access)","Biens donnés au commun",V["gifts"]["doc"],"€/trim.","hypothesis","income")
NV["gifts_total"]=var("mean(gifts)","Biens donnés, en moyenne","La moyenne des biens donnés au commun sur toutes les tranches. C'est ce chiffre qui entre dans les comptes et dans le stock du commun.","€/trim.")
NV["credit_wanted"]=var("credit * (hour_value * hours_contrib + gifts)","Crédit auquel les dons ouvrent droit","Ce que chaque tranche pourrait déduire de son impôt d'après ses dons : le taux du crédit appliqué à la valeur des heures et des biens donnés.","€/trim.",over="income")
NV["credit_received"]=var("refundable * credit_wanted + (1 - refundable) * min(credit_wanted, income_tax)","Crédit réellement reçu","Ce que chaque tranche touche vraiment. Si le crédit est remboursable, c'est tout ce à quoi elle a droit. Sinon, c'est plafonné par son impôt sur le revenu : zéro pour qui n'en paie pas.","€/trim.","policy","income")
NV["credit_paid"]=var("mean(credit_received)","Crédit d'impôt versé","Ce que la réforme coûte à l'État chaque trimestre, en moyenne par adulte : la moyenne de ce que reçoivent les dix tranches.","€/trim.")
NV["access_target"]=var("refundable + (1 - refundable) * if(credit_wanted > 0, min(1, income_tax / credit_wanted), 1)","Accès au crédit constaté","La part du crédit théorique que chaque tranche touche ce trimestre : 1 si le crédit est remboursable, sinon le rapport entre son impôt et le crédit auquel elle aurait droit, plafonné à 1.","part","hypothesis","income")
for k in ["interest","budget","services_target","borrowing","repayment","public_services","debt_ratio"]:
    NV[k]=keep(k)
NV["services_target"]["expr"]="compliance_0 * work_hours_0 * mean((other_tax_rate + income_tax_rate) * wage)"
NV["disposable_income"]=var("income - income_tax - other_tax + credit_received + interest * income_share","Revenu disponible","Ce que chaque tranche a en poche : son revenu, moins tous les prélèvements, plus le crédit reçu et sa part des intérêts de la dette publique. Les intérêts sont répartis comme les revenus, ce qui est une simplification.","€/trim.",over="income")
NV["household_saving"]=var("(borrowing - repayment) * income_share","Épargne prêtée à l'État","Ce que chaque tranche prête à l'État quand il emprunte. Hypothèse simplificatrice : l'effort est réparti comme les revenus.","€/trim.","hypothesis","income")
NV["consumption"]=var("disposable_income - gifts - household_saving","Consommation","Ce que chaque tranche dépense pour elle-même : son revenu disponible, moins les biens donnés au commun, moins ce qu'elle prête à l'État.","€/trim.",over="income")
NV["consumption_total"]=var("mean(consumption)","Consommation moyenne","La moyenne de la consommation sur toutes les tranches, pour les comptes.","€/trim.",better="higher")
NV["commons_services"]=keep("commons_services")
NV["living_standard"]=var("consumption + public_services + commons_services","Niveau de vie élargi","Ce dont dispose chaque tranche : sa consommation, plus les services publics et les services du commun. Ces deux derniers sont supposés profiter également à tous, ce qui pèse proportionnellement plus pour les tranches modestes.","€/trim.",over="income",better="higher")
NV["extended_income"]=var("mean(living_standard)","Revenu élargi",V["extended_income"]["doc"],"€/trim.",better="higher")
NV["deadweight"]=var("if(credit > 0, mean(hours_intrinsic) / mean(hours_contrib), 0)","Effet d'aubaine",V["deadweight"]["doc"],"part",better="lower")
NV["effective_hours"]=var("mean(hours_intrinsic + extrinsic_cohesion * hours_extrinsic)","Heures qui créent du lien",V["effective_hours"]["doc"],"h/trim.","hypothesis")
NV["social_target"]=var("(effective_hours / mean(contrib_hours_0)) ^ cohesion_elasticity","Capital social visé",V["social_target"]["doc"],"indice","hypothesis")
NV["motivation_target"]=var("social_capital ^ motivation_elasticity * max(0, 1 - crowding_out * credit * access)","Motivation visée","Le niveau vers lequel tend la motivation de chaque tranche : tiré vers le haut par le capital social, vers le bas par l'éviction, qui ne joue que là où le crédit est réellement touché.","indice","hypothesis","income")
NV["credit_top_share"]=var("top_share(credit_received, 3)","Part du crédit reçue par les 3 tranches du haut","Sur 100 € de crédit versés par l'État, combien vont aux 30 % les plus aisés. À 0,3, le crédit est réparti comme la population. Au-dessus, il profite surtout au haut de l'échelle.","part du total",better="lower")
NV["credit_bottom_share"]=var("bottom_share(credit_received, 3)","Part du crédit reçue par les 3 tranches du bas","Sur 100 € de crédit versés par l'État, combien vont aux 30 % les plus modestes.","part du total",better="higher")
NV["inequality"]=var("gini(living_standard)","Inégalité des niveaux de vie","L'indice de Gini des niveaux de vie élargis : 0 si toutes les tranches vivent pareil, plus il monte, plus l'écart se creuse. C'est l'indicateur à regarder pour savoir si la réforme resserre ou étire la société.","indice de Gini",better="lower")
NV["top_bottom_ratio"]=var("at(living_standard, 10) / at(living_standard, 1)","Niveau de vie de D10 rapporté à D1","Combien de fois le niveau de vie de la tranche la plus aisée contient celui de la plus modeste.","rapport",better="lower")
NV["hours_gap"]=var("at(hours_contrib, 1) / at(hours_contrib, 10)","Heures données par D1 rapportées à D10","Le temps donné aux communs par la tranche la plus modeste, comparé à la plus aisée. En dessous de 1, les communs sont surtout l'affaire du haut de l'échelle, ce qui limite le brassage social.","rapport",better="higher")
m["vars"]=NV
m["flows"]=[
 {"from":"production","to":"households","value":"output","label":"Revenus de la production"},
 {"from":"households","to":"state","value":"tax","label":"Impôts et prélèvements"},
 {"from":"state","to":"households","value":"credit_paid","label":"Crédit d'impôt communs"},
 {"from":"households","to":"production","value":"consumption_total","label":"Consommation des ménages"},
 {"from":"households","to":"production","value":"gifts_total","label":"Biens achetés puis donnés au commun"},
 {"from":"state","to":"production","value":"public_services","label":"Dépense publique"},
 {"from":"state","to":"households","value":"interest","label":"Intérêts de la dette publique"}]
m["scenarios"]={
 "baseline":{"label":"Sans politique","overrides":{}},
 "non_remboursable":{"label":"Crédit 50 %, non remboursable","overrides":{"credit_rate":0.5}},
 "remboursable":{"label":"Crédit 50 %, remboursable","overrides":{"credit_rate":0.5,"refundable":1}},
 "remboursable_dette":{"label":"Remboursable, financé à crédit","overrides":{"credit_rate":0.5,"refundable":1,"debt_financing":1}}}
m["view"]={"steps":120,"steps_per_year":4,"pinned":["hours_contrib","social_capital","credit_top_share","inequality","public_services"],
 "sweep":{"x":"credit_rate","y":"hour_value","z":"inequality"},"start":"non_remboursable","reference_label":"modèle d'origine, sans politique","money_unit":"€","flow_note":"par adulte et par trimestre"}
for k in ("policy_start","tau_motivation","tau_cohesion"): P[k]["step"]=1
json.dump(m, open(D+'commons_deciles.json','w'), ensure_ascii=False, indent=2)

# ====================================================================== version 2
# Stratification rapprochée de la France réelle (approximation grossière).
m=json.load(open(D+'commons_deciles.json'))
m["version"]=2
labels=[f"D{i}" for i in range(1,10)]+["90-99","Top 1"]
weights=[0.1]*9+[0.09,0.01]
m["dimensions"]={"income":{"label":"Tranche de revenu","labels":labels,"weights":weights}}
rel=[0.18,0.32,0.43,0.52,0.59,0.74,0.93,1.20,1.66,2.70,10.0]      # revenu relatif à la moyenne
assert abs(sum(w*r for w,r in zip(weights,rel))-1)<1e-9
assert abs(sum(w*r for w,r in zip(weights[:5],rel[:5]))-0.204)<1e-9 and abs(sum(w*r for w,r in zip(weights[9:],rel[9:]))-0.343)<1e-9
hours=[70,130,175,205,225,240,255,265,270,275,280]
mean_income=10800                                                    # € par adulte et par trimestre
wage=[round(mean_income*r/h,1) for r,h in zip(rel,hours)]
ir=[0,0,0,0,0.006,0.010,0.015,0.021,0.026,0.065,0.108]
P=m["params"]; V=m["vars"]; S=m["stocks"]
P["wage"].update({"values":wage,"min":5,"max":500,
 "doc":"Ce que produit, et donc ce que rapporte, une heure de travail dans chaque tranche. Les valeurs sont choisies pour que la répartition des revenus ressemble à celle de la France : la moitié du bas reçoit environ 20 % du revenu total, les 10 % du haut environ 34 %, et le 1 % du haut environ 10 %. La moyenne correspond à un revenu d'environ 43 000 € par adulte et par an."})
P["work_hours_0"]={"over":"income","values":hours,"min":0,"max":550,"unit":"h/trim.","status":"calibrated","label":"Heures de travail de départ",
 "doc":"Le nombre d'heures travaillées par trimestre avant la réforme, en moyenne sur tous les adultes de la tranche, y compris ceux qui ne travaillent pas. C'est ce qui distingue le plus le bas de l'échelle : on y trouve surtout des retraités modestes, des chômeurs et des temps partiels, donc peu d'heures. La moyenne nationale, environ 210 heures par trimestre, correspond à 850 heures par an et par adulte."}
P["contrib_hours_0"].update({"values":[4,5,5.5,5.5,6,6,6.5,7,7.5,7.5,6],
 "doc":"Le temps que chaque tranche donne déjà aux communs avant la réforme. Environ un Français sur quatre est bénévole dans une association, et cette proportion monte avec le niveau de diplôme ; en revanche les bénévoles modestes, une fois engagés, donnent souvent plus de temps. Le profil retenu monte donc doucement avec le revenu. Il repose sur des enquêtes par diplôme et non par revenu : c'est le paramètre le moins bien étayé du modèle."})
P["income_tax_rate"].update({"values":ir,"max":0.3,
 "doc":"La part de son revenu que chaque tranche paie en impôt sur le revenu. Les valeurs reproduisent trois faits : moins de la moitié des foyers paient cet impôt, les 10 % les plus aisés en acquittent environ les trois quarts, et il ne représente au total que 3 à 4 % du revenu national. C'est sur cet impôt, et sur lui seul, que s'impute le crédit."})
P["other_tax_rate"].update({"value":0.414,
 "doc":"Tout ce que l'État prélève en dehors de l'impôt sur le revenu : TVA, cotisations sociales, CSG, taxes diverses. C'est de très loin l'essentiel des prélèvements. Le même taux s'applique ici à toutes les tranches, ce qui est proche de ce qu'on observe. Le crédit d'impôt ne peut pas venir en déduction de ces prélèvements."})
S["commons_stock"]["init"]="(hour_value * mean(contrib_hours_0) + gift_rate_0 * mean(wage * work_hours_0)) / depreciation"
V["services_target"]["expr"]="compliance_0 * mean((other_tax_rate + income_tax_rate) * wage * work_hours_0)"
V["credit_top_share"].update({"expr":"top_share(credit_received, 2)","label":"Part du crédit reçue par les 10 % du haut",
 "doc":"Sur 100 € de crédit versés par l'État, combien vont aux 10 % les plus aisés (les deux dernières tranches). À 0,1, le crédit est réparti comme la population. Au-dessus, il profite surtout au haut de l'échelle."})
V["credit_bottom_share"].update({"expr":"bottom_share(credit_received, 5)","label":"Part du crédit reçue par la moitié du bas",
 "doc":"Sur 100 € de crédit versés par l'État, combien vont aux 50 % les plus modestes (les cinq premières tranches). À 0,5, le crédit est réparti comme la population."})
V["top_bottom_ratio"].update({"expr":"at(living_standard, 10) / at(living_standard, 1)","label":"Niveau de vie de la tranche 90-99 rapporté à D1",
 "doc":"Combien de fois le niveau de vie de la tranche 90-99 (les 10 % du haut sans le 1 % du sommet) contient celui de la tranche la plus modeste."})
V["hours_gap"].update({"expr":"at(hours_contrib, 1) / at(hours_contrib, 10)","label":"Heures données par D1 rapportées à la tranche 90-99"})
V["income_top10_share"]={"expr":"top_share(income, 2)","unit":"part du total","status":"calibrated","label":"Part des revenus des 10 % du haut",
 "doc":"La part du revenu total que reçoivent les 10 % les plus aisés. Elle sert de point de contrôle : le modèle doit retomber sur environ 0,34, l'ordre de grandeur mesuré en France avant impôts."}
V["income_bottom50_share"]={"expr":"bottom_share(income, 5)","unit":"part du total","status":"calibrated","label":"Part des revenus de la moitié du bas",
 "doc":"La part du revenu total que reçoit la moitié la plus modeste de la population. Point de contrôle : environ 0,20 en France avant impôts."}
m["guide"]=[
 "C'est le modèle du crédit d'impôt pour les communs, mais la population n'y est plus un adulte moyen. Elle est découpée en onze tranches de revenu : neuf dixièmes de D1 (les 10 % les plus modestes) à D9, puis le dixième du haut coupé en deux, la tranche 90-99 (9 % de la population) et le 1 % du sommet.",
 "Le découpage isole le sommet parce que c'est là que se concentrent les revenus et l'impôt sur le revenu. Les tranches n'ont donc pas toutes le même poids, et les moyennes en tiennent compte.",
 "Quatre choses distinguent les tranches : ce que rapporte une heure de travail, le nombre d'heures travaillées, le temps déjà donné aux communs, et l'impôt sur le revenu. Les autres prélèvements (TVA, cotisations, CSG) pèsent au même taux sur tout le monde.",
 "La question centrale : un crédit d'impôt réduit l'impôt sur le revenu, et celui qui n'en paie pas n'a rien à réduire. Or les quatre premières tranches n'en paient pas et les deux suivantes très peu. Le levier « Crédit remboursable » décide si l'État verse quand même la différence. Sans cela, le modèle suppose que ceux qui ne reçoivent rien finissent par le savoir et cessent de répondre à l'incitation.",
 "Les nœuds dessinés en pile sont détaillés par tranche : leur valeur est une colonne de onze nombres, et leur formule s'applique à chaque tranche. Les fonctions mean(), top_share() ou gini() ramènent une colonne à un seul nombre, pour les comptes de l'État ou pour mesurer les inégalités.",
 "D'où viennent les chiffres : la répartition des revenus suit les ordres de grandeur de la World Inequality Database pour 2023 (moitié du bas 20 %, 10 % du haut 34 %, 1 % du haut environ 10 %) ; l'impôt sur le revenu suit ceux de la DGFiP (environ 44 % de foyers imposés, trois quarts de l'impôt payés par les 10 % les plus aisés) ; le bénévolat s'inspire des enquêtes Recherches et Solidarités. C'est une approximation grossière, ajustée à la main sur quelques repères, pas un calibrage.",
 "Ce que le modèle ignore : la composition des ménages, les prestations sociales, le patrimoine, et le fait qu'en bas de l'échelle une grande part du revenu vient de pensions et d'allocations et non du travail."
]
m["view"]["pinned"]=["hours_contrib","social_capital","credit_top_share","credit_bottom_share","inequality"]
json.dump(m, open(D+'commons_deciles.json','w'), ensure_ascii=False, indent=2)
print("wage", wage)

# ====================================================================== version 3
# Temps ou biens : deux taux de crédit, une générosité en biens par tranche, et un arbitrage.
m=json.load(open(D+'commons_deciles.json'))
m["version"]=3
P=m["params"]; V=m["vars"]; S=m["stocks"]
P["credit_rate"].update({"label":"Taux du crédit sur le temps donné",
 "doc":"La part de la valeur du temps donné au commun que l'État rembourse sous forme de réduction d'impôt. À 0,5, une heure évaluée à 15 € réduit l'impôt de 7,50 €. Ce taux ne concerne que les heures ; les biens ont le leur."})
P["goods_credit_rate"]={"value":0,"min":0,"max":1,"unit":"part","status":"policy","label":"Taux du crédit sur les biens donnés",
 "doc":"La part de la valeur des biens ou de l'argent donnés au commun que l'État rembourse. À 0,5, donner 100 € réduit l'impôt de 50 €. Le distinguer du taux sur le temps permet de choisir ce qu'on veut encourager : des mains, ou des moyens. À titre de repère, la réduction d'impôt française pour les dons aux associations est de 66 %."}
P["gift_rate_0"].update({"over":"income","values":[0.001,0.001,0.0012,0.0014,0.0016,0.0018,0.002,0.0023,0.0027,0.0035,0.006],"max":0.03,
 "doc":"La part de son revenu que chaque tranche donne déjà aux communs en biens ou en argent, avant toute incitation. Le profil retenu monte avec le revenu : six fois plus au sommet qu'en bas, en part du revenu. C'est une hypothèse posée à la main, à régler selon ce que vous croyez de la générosité des uns et des autres."})
del P["gift_rate_0"]["value"]
P["substitution"]={"value":1,"min":0,"max":2,"status":"hypothesis","label":"Propension à remplacer le temps par de l'argent",
 "doc":"Quand les dons en biens ouvrent droit au crédit, celui dont l'heure vaut cher peut préférer faire un chèque plutôt que venir. À 0, personne ne fait ce calcul et temps et biens restent indépendants. À 1, une tranche dont l'heure vaut dix fois la valeur de référence remplace, avec un crédit de 50 % sur les biens, près de la moitié de ses heures par un don. C'est l'hypothèse qui porte l'idée que les modestes donnent des heures et les aisés de l'argent."}
def var(expr, label, doc, unit=None, status="accounting", over=None, better=None):
    v={"expr":expr,"status":status,"label":label,"doc":doc}
    if unit: v["unit"]=unit
    if over: v["over"]=over
    if better: v["better"]=better
    return v
NV={}
for k,v in V.items():
    if k=="hours_contrib":
        NV["hours_wanted"]=var("hours_intrinsic + hours_extrinsic","Heures qu'on donnerait sans arbitrage","Les heures que chaque tranche donnerait si elle ne pouvait pas remplacer son temps par de l'argent : celles données par conviction, plus celles que le crédit sur le temps fait apparaître.","h/trim.",over="income")
        NV["swap_share"]=var("min(1, substitution * credit_goods * access * max(0, 1 - hour_value / net_wage))","Part du temps remplacée par un don","La part de ses heures que chaque tranche préfère remplacer par un don en argent. Elle est nulle sans crédit sur les biens, nulle pour qui n'y a pas accès, et d'autant plus forte que l'heure de travail de la tranche vaut plus que la valeur de référence d'une heure donnée.","part","hypothesis","income","lower")
        NV["hours_swapped"]=var("swap_share * hours_wanted","Heures remplacées par un don","Les heures que chaque tranche ne donne pas parce qu'elle a préféré donner de l'argent à la place.","h/trim.","hypothesis","income")
        NV["hours_contrib"]=var("hours_wanted - hours_swapped","Heures données au commun","Les heures réellement données : celles qu'on donnerait sans arbitrage, moins celles remplacées par un don en argent. C'est ce que l'administration verrait dans les déclarations.","h/trim.",over="income",better="higher")
    elif k=="credit":
        NV[k]=v
        NV[k]["label"]="Crédit sur le temps en vigueur"
        NV["credit_goods"]=var("goods_credit_rate * step(t, policy_start)","Crédit sur les biens en vigueur","Le taux de crédit sur les biens réellement appliqué à un instant donné : zéro avant la date de début, puis le taux choisi.","part","policy")
    else:
        NV[k]=v
V=m["vars"]=NV
V["gifts"].update({"expr":"gift_rate_0 * income * (1 + gift_response * credit_goods * access) + hours_swapped * net_wage","label":"Biens et argent donnés au commun",
 "doc":"Ce que chaque tranche donne autrement qu'en temps. Deux parts : sa générosité habituelle, proportionnelle à son revenu et stimulée par le crédit sur les biens ; et ce qu'elle donne à la place des heures qu'elle a choisi de ne pas faire. Hypothèse : pour chaque heure remplacée, elle donne ce que cette heure lui rapporte en salaire net."})
V["credit_wanted"].update({"expr":"credit * hour_value * hours_contrib + credit_goods * gifts",
 "doc":"Ce que chaque tranche pourrait déduire de son impôt d'après ses dons : le taux sur le temps appliqué à la valeur des heures données, plus le taux sur les biens appliqué aux biens donnés."})
V["effective_hours"]["expr"]="mean((hours_intrinsic + extrinsic_cohesion * hours_extrinsic) * (1 - swap_share))"
V["effective_hours"]["doc"]="Les heures comptées selon le lien social qu'elles produisent : une heure donnée par conviction compte pleinement, une heure incitée pour une fraction, et une heure remplacée par un chèque ne compte pas du tout. C'est par là qu'un don en argent, utile au commun, ne fait rien pour la cohésion."
V["deadweight"]["expr"]="if(credit > 0, mean(hours_intrinsic * (1 - swap_share)) / mean(hours_contrib), 0)"
V["gift_mix"]=var("gifts / (gifts + hour_value * hours_contrib)","Part du don faite en biens","Dans tout ce que donne une tranche, la part qui passe par des biens ou de l'argent plutôt que par du temps, les heures étant comptées à leur valeur de référence. Proche de 0, la tranche donne des mains ; proche de 1, elle donne des moyens.","part",over="income")
V["goods_top10_share"]=var("top_share(gifts, 2)","Part des biens donnés venant des 10 % du haut","Sur 100 € de biens et d'argent donnés aux communs, combien viennent des 10 % les plus aisés.","part du total")
V["hours_top10_share"]=var("top_share(hours_contrib, 2)","Part des heures données venant des 10 % du haut","Sur 100 heures données aux communs, combien viennent des 10 % les plus aisés. À 0,1, ils donnent autant de temps que les autres. En dessous, les communs se font sans eux.","part du total")
m["scenarios"]={
 "baseline":{"label":"Sans politique","overrides":{}},
 "non_remboursable":{"label":"Crédit 50 %, non remboursable","overrides":{"credit_rate":0.5,"goods_credit_rate":0.5}},
 "remboursable":{"label":"Crédit 50 %, remboursable","overrides":{"credit_rate":0.5,"goods_credit_rate":0.5,"refundable":1}},
 "temps_seul":{"label":"Remboursable, sur le temps seul","overrides":{"credit_rate":0.5,"refundable":1}},
 "biens_seuls":{"label":"Remboursable, sur les biens seuls","overrides":{"goods_credit_rate":0.5,"refundable":1}}}
g=m["guide"]
g.insert(4,"Temps ou argent : le crédit a deux taux, un pour les heures et un pour les biens. Les tranches modestes répondent surtout en heures, parce que la récompense pèse lourd face à leur salaire. Les tranches aisées peuvent préférer remplacer leurs heures par un don, et seules les heures créent du lien social. Les scénarios « sur le temps seul » et « sur les biens seuls » permettent de comparer ce que chaque taux encourage.")
m["view"]["pinned"]=["hours_contrib","social_capital","commons_stock","goods_top10_share","hours_top10_share"]
m["view"]["sweep"]={"x":"credit_rate","y":"goods_credit_rate","z":"social_capital"}
m["view"]["start"]="remboursable"
json.dump(m, open(D+'commons_deciles.json','w'), ensure_ascii=False, indent=2)
m=json.load(open(D+'commons_deciles.json'))
m["stocks"]["commons_stock"]["init"]="(hour_value * mean(contrib_hours_0) + mean(gift_rate_0 * wage * work_hours_0)) / depreciation"
json.dump(m, open(D+'commons_deciles.json','w'), ensure_ascii=False, indent=2)
