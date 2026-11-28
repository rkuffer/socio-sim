import json
D='/home/claude/socio-sim/models/'
# ---------------------------------------------------------------- repères 2025 (Md€ courants)
Y=2991.1; X=1009.4; M=1023.8
C=1545.9+69.5                    # ménages + associations
G=719.6+125.0                    # consommation publique + investissement public (ce dernier : estimation)
I=round(Y-C-G-X+M,1)             # investissement privé et stocks, par solde
SPEND=1711.0; DEFICIT=152.5; INT=64.7; DEBT=round(1.156*Y,1)
T=SPEND-DEFICIT; TR=SPEND-G-INT
EMP=30.5; U=0.077
SAVING_RATE=0.183
FOREIGN=0.5; FIRM_DEBT=2100.0; NIIP=-850.0; BENEFITS=40.0
labor_g, prod_g, infl = 0.002, 0.008, 0.017
trend=labor_g+prod_g+infl
YD=round(C/(1-SAVING_RATE),1)
R=round(Y+TR+INT*(1-FOREIGN)-T-YD,1)
foreign_assets=NIIP+DEBT*FOREIGN
# Pour que le patrimoine reste stable par rapport au revenu, il doit valoir épargne / croissance.
wealth=round(SAVING_RATE*YD/trend,1)
FIRM_DEBT=round(wealth-DEBT*(1-FOREIGN)-foreign_assets,1)
c_w=0.03; c_y=round((C-c_w*wealth)/YD,4)
kappa=round(FIRM_DEBT/Y,3); K=kappa*Y; dep=round(I/K-trend,4)
unemployed=EMP/(1-U)*U
print(dict(I=I,T=T,TR=TR,DEBT=DEBT,YD=YD,R=R,foreign_assets=foreign_assets,wealth=wealth,c_y=c_y,dep=dep,unemployed=round(unemployed,2)))

def p(value,label,doc,unit=None,status="calibrated",lo=None,hi=None,step=None):
    d={"value":value,"status":status,"label":label,"doc":doc}
    if unit: d["unit"]=unit
    if lo is not None: d["min"]=lo
    if hi is not None: d["max"]=hi
    if step is not None: d["step"]=step
    return d
def v(expr,label,doc,unit=None,status="accounting",better=None,threshold=None):
    d={"expr":expr,"status":status,"label":label,"doc":doc}
    if unit: d["unit"]=unit
    if better: d["better"]=better
    if threshold is not None: d["threshold"]=threshold
    return d
def s(init,delta,label,doc,unit="Md€",status="accounting",holder=None,issuer=None,better=None):
    d={"init":init,"delta":delta,"status":status,"label":label,"doc":doc,"unit":unit}
    if holder: d["holder"]=holder
    if issuer: d["issuer"]=issuer
    if better: d["better"]=better
    return d

params={
 # --- point de départ
 "output_0":p(Y,"PIB de 2025","La richesse produite en France en 2025, en milliards d'euros. C'est le point de départ de la simulation : tous les autres montants de départ en découlent.","Md€",lo=2500,hi=3500),
 "income_0":p(YD,"Revenu disponible des ménages en 2025","Ce que les ménages avaient à dépenser ou à épargner en 2025, une fois payés les impôts et reçues les prestations. Il est choisi pour que le taux d'épargne de départ soit d'environ 18 %, le niveau observé.","Md€",lo=1500,hi=2500),
 "employment_0":p(EMP,"Emploi en 2025","Le nombre de personnes en emploi en France fin 2025, en millions.","M",lo=25,hi=35),
 "exports_0":p(X,"Exportations de 2025","Ce que la France a vendu au reste du monde en 2025.","Md€",lo=700,hi=1300),
 "debt_0":p(DEBT,"Dette publique fin 2025","Ce que les administrations publiques devaient fin 2025 : environ 116 % du PIB.","Md€",lo=2500,hi=4500),
 "firm_debt_0":p(FIRM_DEBT,"Créances des ménages sur les entreprises fin 2025","Tout ce que les ménages possèdent à travers les entreprises : actions, parts, prêts faits par leurs banques, et la valeur de leurs logements, que le modèle range avec le capital productif. Le montant est déduit, pas mesuré : il est choisi pour que le patrimoine des ménages reste stable par rapport à leur revenu quand tout croît au même rythme.","Md€",lo=5000,hi=16000),
 "foreign_assets_0":p(foreign_assets,"Avoirs à l'étranger fin 2025","Ce que les résidents français possèdent à l'étranger, net de ce que les étrangers possèdent en France hors dette publique. Ordre de grandeur posé pour que la position extérieure totale de la France soit négative d'environ 850 milliards.","Md€",lo=0,hi=2000),
 "apparent_rate_0":p(round(INT/DEBT,4),"Taux payé sur la dette en 2025","Les intérêts versés en 2025 rapportés à la dette. Il est bas parce qu'une grande partie de la dette a été empruntée quand les taux étaient presque nuls.","/an",lo=0,hi=0.06),
 # --- tendances
 "labor_growth":p(labor_g,"Croissance de la population active","De combien le nombre de personnes qui travaillent ou cherchent un emploi augmente chaque année. 0,002 fait 0,2 % par an.","/an","hypothesis",-0.005,0.01),
 "productivity_growth":p(prod_g,"Gains de productivité","De combien augmente chaque année ce que produit un travailleur, hors hausse des prix. 0,008 fait 0,8 % par an, proche du rythme récent. Attention : dans ce modèle, c'est la demande qui décide de la production. Des gains de productivité plus forts permettent de produire autant avec moins de monde, mais ne créent pas d'eux-mêmes les achats supplémentaires : ils y font donc monter le chômage, ce qui est une limite du modèle plus qu'un résultat.","/an","hypothesis",0,0.025),
 "inflation":p(infl,"Inflation","La hausse annuelle des prix. Tous les montants du modèle sont en euros courants : ils gonflent avec les prix. L'inflation allège le poids de la dette, puisque la dette, elle, ne gonfle pas.","/an","hypothesis",0,0.05),
 "world_growth":p(0.01,"Croissance de la demande étrangère","De combien augmente chaque année, hors prix, ce que le reste du monde achète à la France. Le modèle ne connaît ni compétitivité ni taux de change : les exportations suivent simplement cette tendance.","/an","hypothesis",-0.01,0.04),
 "unemployment_ref":p(U,"Chômage de référence","Le taux de chômage de 2025. Il sert à définir le PIB potentiel : ce que l'économie produit quand le chômage est à ce niveau.","part",lo=0.04,hi=0.12),
 # --- comportements
 "consumption_income":p(c_y,"Part du revenu consommée","Sur un euro de revenu attendu, combien les ménages dépensent. Le reste est épargné. La valeur est réglée pour retrouver la consommation de 2025.","part","hypothesis",0.5,0.95),
 "consumption_wealth":p(c_w,"Part du patrimoine financier consommée","Chaque année, les ménages dépensent aussi une petite part de leur épargne accumulée. À 0,03, c'est 3 %. Conséquence importante : comme la dette publique est une épargne pour ceux qui la détiennent, plus elle grossit, plus elle soutient la consommation.","/an","hypothesis",0,0.08),
 "retained_share":p(round(R/Y,5),"Part du PIB gardée par les entreprises","La part de la production que les entreprises conservent pour financer leurs investissements au lieu de la distribuer en salaires et dividendes.","part",lo=0.03,hi=0.2),
 "capital_ratio":p(kappa,"Capital nécessaire par euro produit","Combien d'euros d'équipements, de bâtiments, de logements et de logiciels il faut pour produire un euro par an. À 3,6, produire 100 demande 360 de capital. Ordre de grandeur déduit du patrimoine des ménages.","ans",lo=2,hi=5),
 "depreciation":p(dep,"Usure du capital","La part du capital qui s'use ou se périme chaque année et qu'il faut remplacer. Elle est faible parce que le capital compte ici beaucoup de logements, qui durent longtemps.","/an",lo=0.005,hi=0.08),
 "investment_speed":p(0.06,"Vitesse d'ajustement de l'investissement","Quand les entreprises ont moins de capital qu'il n'en faut pour la production attendue, quelle part de l'écart elles comblent dans l'année. Plus elle est haute, plus l'investissement amplifie les à-coups de l'activité.","/an","hypothesis",0,0.3),
 "import_share":p(round(M/(C+G+I+X),4),"Part importée de la demande","Sur un euro dépensé en France ou exporté, combien est importé. À 0,255, un quart de toute dépense part à l'étranger. C'est une fuite : elle réduit l'effet d'une relance sur l'activité intérieure.","part",lo=0.1,hi=0.4),
 # --- État
 "spending_share_0":p(round(G/Y,4),"Dépenses de fonctionnement et d'investissement en 2025","Le niveau observé en 2025, en part du PIB. Il sert de point de départ ; pour tester une politique, c'est le levier du même nom qu'il faut régler.","part du PIB potentiel",lo=0.2,hi=0.36),
 "transfer_share_0":p(round((TR-BENEFITS)/Y,4),"Prestations et transferts en 2025","Le niveau observé en 2025, hors indemnités de chômage.","part du PIB potentiel",lo=0.15,hi=0.35),
 "tax_share_0":p(round(T/Y,4),"Recettes publiques en 2025","Le niveau observé en 2025, en part du PIB.","part du PIB",lo=0.4,hi=0.62),
 "base_rate_0":p(0.035,"Taux d'intérêt de marché en 2025","Le taux auquel l'État empruntait à dix ans fin 2025, arrondi. Ordre de grandeur posé.","/an",lo=0,hi=0.08),
 "expected_growth_0":p(round(trend,4),"Croissance attendue en 2025","Le rythme de croissance, prix compris, sur lequel ménages et entreprises comptaient en 2025.","/an",lo=0,hi=0.06),
 "expectation_time":p(3,"Temps d'ajustement des attentes","En combien d'années ménages et entreprises révisent la croissance qu'ils attendent quand la tendance change.","ans","hypothesis",1,10,1),
 "rate_effect":p(2,"Effet des taux sur l'investissement","De combien le capital que les entreprises souhaitent détenir baisse quand le taux d'intérêt monte. À 2, un point de taux en plus réduit le capital souhaité de 2 %. À 0, les taux n'ont aucun effet sur l'investissement.","par point de taux","hypothesis",0,8),
 "spending_share":p(round(G/Y,4),"Dépenses publiques de fonctionnement et d'investissement","Ce que les administrations dépensent pour fonctionner et investir : salaires des agents, achats, équipements. Exprimé en part du PIB potentiel, soit environ 28 %. C'est le premier levier budgétaire. Il s'applique à partir de 2026.","part du PIB potentiel","policy",0.2,0.36),
 "transfer_share":p(round((TR-BENEFITS)/Y,4),"Prestations et transferts","Ce que les administrations reversent aux ménages : retraites, remboursements de santé, allocations, hors indemnités de chômage. Exprimé en part du PIB potentiel, soit environ 25 %. C'est le deuxième levier. Il s'applique à partir de 2026.","part du PIB potentiel","policy",0.15,0.35),
 "tax_share":p(round(T/Y,4),"Recettes publiques","Tout ce que les administrations prélèvent, impôts et cotisations, en part du PIB : environ 52 %. C'est le troisième levier. Il s'applique à partir de 2026.","part du PIB","policy",0.4,0.62),
 "benefit_0":p(round(BENEFITS/unemployed,2),"Indemnité moyenne par chômeur en 2025","Ce que coûte un chômeur en indemnités par an, en milliers d'euros, tous chômeurs confondus. Ordre de grandeur posé. Il fait monter automatiquement les dépenses quand le chômage monte.","k€/an",lo=0,hi=40),
 "base_rate":p(0.035,"Taux d'intérêt de marché","Le taux auquel l'État emprunte à partir de 2026, hors prime de risque. Il est nettement plus élevé que le taux moyen payé sur la dette existante : c'est pourquoi la charge d'intérêts va monter même si rien ne change.","/an","hypothesis",0,0.08),
 "debt_maturity":p(8,"Durée moyenne de la dette","En combien d'années la dette est renouvelée. Avec 8 ans, il faut environ une décennie pour que le taux moyen payé rattrape le taux de marché.","ans",lo=2,hi=15,step=1),
 "risk_threshold":p(1.2,"Seuil de défiance des prêteurs","Le niveau de dette, en proportion du PIB, à partir duquel les prêteurs demandent une prime. À 1,2, c'est 120 % du PIB.","part du PIB","hypothesis",0.6,2.5),
 "risk_sensitivity":p(0.02,"Prime de risque par point de dette","De combien le taux monte pour chaque fois que la dette dépasse le seuil de 100 % du PIB supplémentaires. À 0,02, une dette à 170 % avec un seuil à 120 % ajoute un point de taux. À 0, les prêteurs ne réagissent jamais.","/an","hypothesis",0,0.1),
 "foreign_share":p(FOREIGN,"Part de la dette publique détenue à l'étranger","Environ la moitié de la dette publique française est détenue par des non-résidents. Les intérêts correspondants sortent du pays au lieu de revenir aux ménages.","part",lo=0,hi=1),
}
TREND="expected_growth_0"
stocks={
 "growth_expectation":s("expected_growth_0","(trend_growth - growth_expectation) / expectation_time","Croissance attendue","Le rythme de croissance, prix compris, sur lequel ménages et entreprises comptent. Il se rapproche peu à peu de la tendance réelle quand celle-ci change.","/an","hypothesis"),
 "last_output":s(f"output_0 / (1 + {TREND})","output - last_output","PIB de l'année précédente","Le PIB de l'an dernier. Les entreprises et les prêteurs s'en servent pour former leurs attentes. C'est par lui que l'économie réagit avec un an de retard, et c'est ce retard qui permet au modèle de se calculer sans tourner en rond."),
 "last_income":s(f"income_0 / (1 + {TREND})","disposable_income - last_income","Revenu des ménages de l'année précédente","Le revenu disponible de l'an dernier. Les ménages règlent leurs dépenses sur lui plutôt que sur le revenu de l'année, qu'ils ne connaissent pas encore."),
 "capital":s("capital_ratio * output_0","investment - depreciation * capital","Capital productif","La valeur des équipements, bâtiments et logiciels des entreprises et des logements. Il grossit de l'investissement et s'use chaque année."),
 "debt_home":s("debt_0 * (1 - foreign_share)","deficit * (1 - foreign_share)","Dette publique détenue en France","La part de la dette publique détenue par les résidents, directement ou à travers leurs banques et assurances-vie. C'est une dette pour l'État et une épargne pour les ménages.",holder="households",issuer="state"),
 "debt_abroad":s("debt_0 * foreign_share","deficit * foreign_share","Dette publique détenue à l'étranger","La part de la dette publique détenue par le reste du monde.",holder="world",issuer="state"),
 "firm_debt":s("firm_debt_0","investment - retained","Créances des ménages sur les entreprises","Ce que les ménages possèdent à travers les entreprises et leurs logements. Elles augmentent chaque année de la part de l'investissement que les entreprises ne financent pas elles-mêmes.",holder="households",issuer="firms"),
 "foreign_assets":s("foreign_assets_0","exports - imports - interest_abroad + deficit * foreign_share","Avoirs nets à l'étranger","Ce que les résidents possèdent à l'étranger, hors dette publique. Il bouge avec le solde des échanges, les intérêts versés aux étrangers, et la part du déficit que l'étranger finance.",holder="households",issuer="world"),
 "apparent_rate":s("apparent_rate_0","(market_rate - apparent_rate) / debt_maturity","Taux moyen payé sur la dette","Le taux d'intérêt moyen de toute la dette publique. Il se rapproche lentement du taux de marché, au rythme où les anciens emprunts sont remplacés par des nouveaux.","/an","calibrated",better="lower"),
}
variables={
 "trend_growth":v("labor_growth + productivity_growth + inflation","Croissance tendancielle","Le rythme auquel l'économie grossit en euros courants quand tout va normalement : population active, productivité et prix additionnés.","/an"),
 "price_level":v("(1 + inflation) ^ t","Niveau des prix","L'indice des prix, 1 en 2025. Il sert à passer des euros courants aux euros de 2025.","indice"),
 "labor_force":v("employment_0 / (1 - unemployment_ref) * (1 + labor_growth) ^ t","Population active","Le nombre de personnes qui travaillent ou cherchent un emploi, en millions.","M","calibrated"),
 "productivity":v("output_0 / employment_0 * (1 + productivity_growth + inflation) ^ t","Production par travailleur","Ce que produit un travailleur en un an, en milliers d'euros courants. Elle augmente avec les gains de productivité et avec les prix.","k€/an","calibrated"),
 "potential":v("productivity * labor_force * (1 - unemployment_ref)","PIB potentiel","Ce que l'économie produirait si le chômage restait à son niveau de référence. C'est le repère sur lequel l'État règle ses dépenses, pour qu'elles ne baissent pas quand l'activité ralentit.","Md€"),
 "public_debt":v("debt_home + debt_abroad","Dette publique","Toute la dette des administrations, qu'elle soit détenue en France ou à l'étranger.","Md€",better="lower"),
 "debt_ratio_expected":v("public_debt / (last_output * (1 + growth_expectation))","Dette rapportée au PIB attendu","La dette comparée au PIB que les prêteurs attendent pour l'année. C'est ce qu'ils regardent pour fixer la prime de risque.","part du PIB"),
 "risk_premium":v("risk_sensitivity * max(0, debt_ratio_expected - risk_threshold)","Prime de risque","Le supplément de taux que demandent les prêteurs quand la dette dépasse le seuil de défiance. Nulle en dessous.","/an","hypothesis","lower"),
 "reform":v("step(t, 1)","Réformes en vigueur","Vaut 0 en 2025, année observée, puis 1 à partir de 2026. C'est l'interrupteur qui fait entrer en vigueur les leviers et les hypothèses de taux.","0 ou 1","policy"),
 "market_rate":v("base_rate_0 + (base_rate - base_rate_0) * reform + risk_premium","Taux des nouveaux emprunts","Le taux auquel l'État emprunte cette année : le taux de marché plus la prime de risque.","/an",better="lower"),
 "interest":v("apparent_rate * public_debt","Intérêts de la dette publique","Ce que l'État verse en intérêts dans l'année : le taux moyen appliqué à toute la dette.","Md€/an",better="lower"),
 "interest_home":v("apparent_rate * debt_home","Intérêts versés aux résidents","La part des intérêts qui revient aux ménages français et soutient leur revenu.","Md€/an"),
 "interest_abroad":v("apparent_rate * debt_abroad","Intérêts versés à l'étranger","La part des intérêts qui quitte le pays.","Md€/an",better="lower"),
 "wealth":v("debt_home + firm_debt + foreign_assets","Patrimoine financier des ménages","Tout ce que les ménages possèdent en créances : sur l'État, sur les entreprises et sur l'étranger. Le logement n'est pas compté.","Md€"),
 "expected_income":v("last_income * (1 + growth_expectation)","Revenu attendu par les ménages","Le revenu sur lequel les ménages comptent cette année : celui de l'an dernier, augmenté de la croissance habituelle.","Md€/an","hypothesis"),
 "consumption":v("consumption_income * expected_income + consumption_wealth * wealth","Consommation des ménages","Ce que les ménages dépensent : une part de leur revenu attendu, plus une petite part de leur patrimoine financier. C'est plus de la moitié du PIB.","Md€/an","hypothesis"),
 "expected_output":v("last_output * (1 + growth_expectation)","Production attendue par les entreprises","Ce que les entreprises pensent vendre cette année : la production de l'an dernier, augmentée de la croissance habituelle.","Md€/an","hypothesis"),
 "capital_target":v("capital_ratio * expected_output * (1 - rate_effect * (market_rate - base_rate_0))","Capital souhaité","Le capital que les entreprises voudraient détenir : de quoi produire ce qu'elles pensent vendre, un peu moins quand emprunter coûte plus cher qu'en 2025.","Md€","hypothesis"),
 "investment":v("(depreciation + growth_expectation) * capital + investment_speed * (capital_target - capital)","Investissement privé","Ce que les entreprises et les ménages investissent : de quoi remplacer le capital usé et suivre la croissance attendue, plus ou moins un ajustement selon que le capital est en dessous ou au-dessus du niveau souhaité.","Md€/an","hypothesis"),
 "public_spending":v("(spending_share_0 + (spending_share - spending_share_0) * reform) * potential","Dépenses publiques de fonctionnement et d'investissement","Ce que les administrations dépensent dans l'année pour fonctionner et investir. Réglé sur le PIB potentiel, donc insensible aux à-coups de l'activité.","Md€/an","policy"),
 "exports":v("exports_0 * (1 + world_growth + inflation) ^ t","Exportations","Ce que le reste du monde achète à la France.","Md€/an","hypothesis"),
 "final_demand":v("consumption + investment + public_spending + exports","Demande totale","Tout ce qui est acheté dans l'année : par les ménages, les entreprises, l'État et l'étranger. Une partie est produite en France, l'autre importée.","Md€/an"),
 "imports":v("import_share * final_demand","Importations","La part de la demande totale servie par l'étranger.","Md€/an","calibrated"),
 "output":v("final_demand - imports","PIB","La richesse produite en France dans l'année, en euros courants : tout ce qui est acheté, moins ce qui est importé. Dans ce modèle, c'est la demande qui décide de la production : les entreprises produisent ce qu'on leur achète.","Md€/an",better="higher"),
 "growth":v("output / last_output - 1 - inflation","Croissance du PIB, hors prix","De combien le PIB augmente par rapport à l'an dernier, une fois retirée la hausse des prix. 0,01 fait 1 %.","/an",better="higher"),
 "output_gap":v("output / potential - 1","Écart au PIB potentiel","De combien l'activité dépasse ou manque le niveau normal. Positif, l'économie est en surchauffe ; négatif, elle tourne au ralenti.","part"),
 "employment":v("output / productivity","Emploi","Le nombre de personnes nécessaires pour produire le PIB de l'année, en millions.","M",better="higher"),
 "unemployed":v("max(0, labor_force - employment)","Chômeurs","Les personnes de la population active qui n'ont pas d'emploi, en millions.","M",better="lower"),
 "unemployment_rate":v("unemployed / labor_force","Taux de chômage","La part de la population active sans emploi. En dessous de 5 % environ, le modèle sort de son domaine de validité : une vraie économie buterait sur ses capacités et les prix s'emballeraient, ce qu'il ne sait pas représenter.","part",better="lower"),
 "benefits":v("benefit_0 * (1 + productivity_growth + inflation) ^ t * unemployed","Indemnités de chômage","Ce que l'État verse aux chômeurs. Elles montent toutes seules quand le chômage monte : c'est un amortisseur automatique.","Md€/an"),
 "transfers":v("(transfer_share_0 + (transfer_share - transfer_share_0) * reform) * potential + benefits","Prestations versées aux ménages","Retraites, santé, allocations et indemnités de chômage.","Md€/an","policy"),
 "taxes":v("(tax_share_0 + (tax_share - tax_share_0) * reform) * output","Recettes publiques","Tout ce que les administrations prélèvent dans l'année. Proportionnelles au PIB, elles baissent d'elles-mêmes quand l'activité ralentit.","Md€/an","policy"),
 "retained":v("retained_share * output","Revenus gardés par les entreprises","Ce que les entreprises conservent pour financer une partie de leurs investissements.","Md€/an"),
 "household_income":v("output - retained","Revenus versés aux ménages","Tout ce que la production distribue aux ménages : salaires, revenus des indépendants, dividendes, loyers.","Md€/an"),
 "disposable_income":v("household_income + transfers + interest_home - taxes","Revenu disponible des ménages","Ce que les ménages ont à dépenser ou à épargner : leurs revenus, plus les prestations et les intérêts reçus, moins les prélèvements.","Md€/an",better="higher"),
 "saving_rate":v("(disposable_income - consumption) / disposable_income","Taux d'épargne des ménages","La part de leur revenu disponible que les ménages ne dépensent pas.","part"),
 "deficit":v("public_spending + transfers + interest - taxes","Déficit public","Ce que les administrations dépensent en plus de ce qu'elles encaissent. Il s'ajoute chaque année à la dette.","Md€/an",better="lower"),
 "deficit_ratio":v("deficit / output","Déficit public en part du PIB","Le déficit comparé à la richesse produite. Les règles européennes fixent le repère à 0,03, soit 3 %.","part du PIB",better="lower",threshold=0.03),
 "primary_ratio":v("(deficit - interest) / output","Déficit hors intérêts","Le déficit qu'il resterait si la dette ne coûtait rien. C'est la partie sur laquelle la politique budgétaire a prise directement.","part du PIB",better="lower"),
 "interest_ratio":v("interest / output","Charge d'intérêts en part du PIB","Ce que coûte la dette chaque année, comparé à la richesse produite.","part du PIB",better="lower"),
 "debt_ratio":v("public_debt / output","Dette publique en part du PIB","La dette comparée à la richesse produite dans l'année. À 1,16, elle vaut 116 % du PIB.","part du PIB",better="lower"),
 "trade_ratio":v("(exports - imports) / output","Solde des échanges en part du PIB","Ce que la France vend à l'étranger moins ce qu'elle lui achète, comparé au PIB. Négatif, elle achète plus qu'elle ne vend.","part du PIB",better="higher"),
 "real_output":v("output / price_level","PIB en euros de 2025","Le PIB une fois retirée la hausse des prix, pour comparer les années entre elles.","Md€ de 2025",better="higher"),
}
m={
 "name":"france","title":"France, à grands traits","version":1,
 "description":"L'économie française réduite à quatre acteurs : ménages, entreprises, administrations publiques, reste du monde. Un pas par an, de 2025 à 2050, en milliards d'euros courants.",
 "time_unit":"an",
 "guide":[
  "Ce modèle réduit l'économie française à quatre acteurs qui s'échangent de l'argent : les ménages, les entreprises, les administrations publiques (État, collectivités, Sécurité sociale) et le reste du monde. Il part des comptes de 2025 et avance année par année jusqu'en 2050.",
  "Le circuit : les entreprises produisent ce qu'on leur achète et versent des revenus aux ménages. Les ménages consomment, paient des impôts, reçoivent des prestations et épargnent le reste. L'État dépense, prélève, et emprunte la différence. Une partie de toute dépense part en importations, et l'étranger achète des exportations.",
  "Rien ne se perd : ce qu'un acteur dépense en plus de ce qu'il gagne, un autre doit le lui prêter. Le déficit de l'État est l'épargne de ceux qui lui prêtent, en France ou à l'étranger. Le moteur vérifie cette égalité chaque année pour les quatre acteurs.",
  "Trois leviers budgétaires sont proposés : les dépenses de fonctionnement et d'investissement, les prestations, les recettes. Les hypothèses à discuter sont en orange : les gains de productivité, le comportement de consommation, la réaction des prêteurs quand la dette monte.",
  "L'année 2025 est observée : elle est la même dans tous les scénarios, et les leviers n'agissent qu'à partir de 2026. Le scénario de départ prolonge la politique de 2025 sans rien changer. La charge d'intérêts y monte d'elle-même, parce que la dette ancienne, empruntée à taux très bas, est peu à peu remplacée par de la dette au taux d'aujourd'hui.",
  "D'où viennent les chiffres : le point de départ reprend les comptes nationaux de l'Insee pour 2025 (PIB, consommation, échanges extérieurs, dépenses et recettes publiques, déficit, dette, intérêts, emploi, chômage, taux d'épargne). L'investissement public, le patrimoine des ménages, les avoirs à l'étranger, les indemnités de chômage, le capital et le taux de marché sont des ordres de grandeur posés ou déduits, pas des mesures.",
  "Ce que le modèle ne sait pas faire : il n'a ni prix qui s'ajustent, ni salaires, ni taux de change, ni limite de capacité. La production suit toujours la demande. Une relance y fait donc toujours baisser le chômage, sans inflation, ce qui cesse d'être crédible quand le chômage devient très bas. C'est un outil pour comprendre des enchaînements comptables, pas pour prévoir."
 ],
 "units":{"Md€":"des milliards d'euros courants.","Md€/an":"des milliards d'euros courants par an.","Md€ de 2025":"des milliards d'euros, hausse des prix retirée.","M":"des millions de personnes.","k€/an":"des milliers d'euros par personne et par an.","/an":"une proportion par an : 0,02 veut dire 2 % par an.","part":"une proportion entre 0 et 1 : 0,05 veut dire 5 %.","part du PIB":"une proportion du PIB de l'année : 0,05 veut dire 5 % du PIB.","part du PIB potentiel":"une proportion du PIB potentiel.","ans":"une durée en années.","indice":"un indice sans unité, 1 en 2025."},
 "sectors":{"households":"Ménages","firms":"Entreprises","state":"Administrations publiques","world":"Reste du monde"},
 "params":params,"stocks":stocks,"vars":variables,
 "flows":[
  {"from":"firms","to":"households","value":"household_income","label":"Revenus versés aux ménages"},
  {"from":"households","to":"firms","value":"consumption","label":"Consommation des ménages"},
  {"from":"state","to":"firms","value":"public_spending","label":"Dépenses publiques"},
  {"from":"world","to":"firms","value":"exports","label":"Exportations"},
  {"from":"firms","to":"world","value":"imports","label":"Importations"},
  {"from":"households","to":"state","value":"taxes","label":"Impôts et cotisations"},
  {"from":"state","to":"households","value":"transfers","label":"Prestations"},
  {"from":"state","to":"households","value":"interest_home","label":"Intérêts versés aux résidents"},
  {"from":"state","to":"world","value":"interest_abroad","label":"Intérêts versés à l'étranger"}],
 "scenarios":{
  "inchange":{"label":"Politique inchangée","overrides":{}},
  "recettes":{"label":"Recettes +2 points","overrides":{"tax_share":round(T/Y+0.02,4)}},
  "depenses":{"label":"Dépenses −2 points","overrides":{"spending_share":round(G/Y-0.02,4)}},
  "effort":{"label":"Les deux à la fois","overrides":{"tax_share":round(T/Y+0.02,4),"spending_share":round(G/Y-0.02,4)}},
  "taux":{"label":"Taux de marché à 5,5 %","overrides":{"base_rate":0.055}},
  "monde":{"label":"Demande étrangère en panne","overrides":{"world_growth":0.0}}},
 "view":{"steps":26,"steps_per_year":1,"start_year":2025,"pinned":["growth","unemployment_rate","deficit_ratio","debt_ratio","interest_ratio"],
  "sweep":{"x":"tax_share","y":"spending_share","z":"debt_ratio"},"start":"inchange","reference_label":"politique inchangée","money_unit":"Md€","flow_note":"en milliards d'euros par an"}
}
json.dump(m, open(D+'france.json','w'), ensure_ascii=False, indent=2)
print(len(params),"paramètres,",len(stocks),"stocks,",len(variables),"variables")
